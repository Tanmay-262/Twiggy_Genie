import { createGoogleGenerativeAI } from "@ai-sdk/google";

export function getPrimaryModelName(): string {
  return process.env.LLM_MODEL || "gemini-3.8-flash";
}

export function getFallbackModelName(): string {
  return process.env.LLM_FALLBACK_MODEL || "gemini-3.5-flash-lite";
}

export function createLanguageModel(modelName: string) {
  const provider = process.env.LLM_PROVIDER || "google";
  if (provider !== "google") {
    throw new Error(`Unsupported LLM_PROVIDER: ${provider}`);
  }
  const google = createGoogleGenerativeAI({
    apiKey: process.env.GEMINI_API_KEY,
  });
  return google(modelName);
}

export function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { status?: number })?.status;
  if (status === 503 || status === 429 || status === 408 || status === 504) {
    return true;
  }
  return /503|429|timeout|timed out|high demand|rate limit|resource exhausted|unavailable/i.test(
    msg
  );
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
