import { createGoogleGenerativeAI } from "@ai-sdk/google";

export function getPrimaryModelName(): string {
  return process.env.LLM_MODEL || "gemini-3.8-flash";
}

export function getFallbackModelName(): string {
  return process.env.LLM_FALLBACK_MODEL || "gemini-3.5-flash-lite";
}

function createThoughtSignatureFetch(): typeof fetch {
  const sigMap = new Map<string, string>();
  const decoder = new TextDecoder();

  const extractFromObj = (obj: {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          functionCall?: { name: string; args?: unknown };
          thoughtSignature?: string;
        }>;
      };
    }>;
  }) => {
    for (const cand of obj?.candidates ?? []) {
      for (const p of cand?.content?.parts ?? []) {
        if (p.functionCall && p.thoughtSignature) {
          const key = `${p.functionCall.name}:${JSON.stringify(p.functionCall.args ?? {})}`;
          sigMap.set(key, p.thoughtSignature);
        }
      }
    }
  };

  return async (input, init) => {
    if (init?.body && typeof init.body === "string") {
      try {
        const body = JSON.parse(init.body);
        if (Array.isArray(body.contents)) {
          for (const c of body.contents) {
            if (c.role === "model" && Array.isArray(c.parts)) {
              for (const p of c.parts) {
                if (p.functionCall && !p.thoughtSignature) {
                  const key = `${p.functionCall.name}:${JSON.stringify(p.functionCall.args ?? {})}`;
                  const sig = sigMap.get(key);
                  if (sig) p.thoughtSignature = sig;
                }
              }
            }
          }
          init = { ...init, body: JSON.stringify(body) };
        }
      } catch {
        // leave body untouched if not JSON
      }
    }

    const res = await fetch(input, init);
    if (!res.body) return res;

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const txt = await res.clone().text();
      try {
        extractFromObj(JSON.parse(txt));
      } catch {
        // ignore parse errors
      }
      return res;
    }

    // Streaming SSE: inspect chunks without buffering
    let buffer = "";
    const transform = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const clean = line.replace(/^data:\s*/, "").trim();
          if (clean.startsWith("{")) {
            try {
              extractFromObj(JSON.parse(clean));
            } catch {
              // ignore partial JSON
            }
          }
        }
      },
    });

    return new Response(res.body.pipeThrough(transform), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

export function createLanguageModel(modelName: string) {
  const provider = process.env.LLM_PROVIDER || "google";
  if (provider !== "google") {
    throw new Error(`Unsupported LLM_PROVIDER: ${provider}`);
  }
  const google = createGoogleGenerativeAI({
    apiKey: process.env.GEMINI_API_KEY,
    fetch: createThoughtSignatureFetch(),
  });
  return google(modelName);
}

export function isRetryableModelError(err: unknown): boolean {
  if (!err) return false;
  const anyErr = err as {
    statusCode?: number;
    status?: number;
    lastError?: unknown;
    cause?: unknown;
    message?: string;
  };
  const status = anyErr.statusCode ?? anyErr.status;
  if (status === 503 || status === 429 || status === 408 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (
    /503|429|timeout|timed out|high demand|rate limit|quota|exceeded|resource_exhausted|resource exhausted|unavailable/i.test(
      msg
    )
  ) {
    return true;
  }
  if (anyErr.lastError && isRetryableModelError(anyErr.lastError)) {
    return true;
  }
  if (anyErr.cause && isRetryableModelError(anyErr.cause)) {
    return true;
  }
  return false;
}

export async function runWithModelFallback<T>(
  fn: (modelName: string) => Promise<T>,
  contextLabel = "agent"
): Promise<{ result: T; modelUsed: string; fellBack: boolean }> {
  const primary = getPrimaryModelName();
  const fallback = getFallbackModelName();

  try {
    const result = await fn(primary);
    console.info(`[LLM] ${contextLabel} served by primary model: ${primary}`);
    return { result, modelUsed: primary, fellBack: false };
  } catch (err) {
    if (!isRetryableModelError(err) || primary === fallback) {
      throw err;
    }
    console.warn(
      `[LLM] ${contextLabel} primary model ${primary} failed (${err instanceof Error ? err.message : String(err)}), falling back to ${fallback}`
    );
    const result = await fn(fallback);
    console.info(`[LLM] ${contextLabel} served by fallback model: ${fallback}`);
    return { result, modelUsed: fallback, fellBack: true };
  }
}
