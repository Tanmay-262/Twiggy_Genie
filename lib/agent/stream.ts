import { streamText } from "ai";
import {
  createLanguageModel,
  getFallbackModelName,
  getPrimaryModelName,
  isRetryableModelError,
} from "./model";

type StreamTextParams = Omit<Parameters<typeof streamText>[0], "model">;

export async function streamTextWithFallback(
  params: StreamTextParams,
  contextLabel = "chat"
): Promise<Response> {
  const primary = getPrimaryModelName();
  const fallback = getFallbackModelName();
  const decoder = new TextDecoder();

  async function openStream(modelName: string) {
    let capturedError: unknown = null;
    const result = streamText({
      ...params,
      model: createLanguageModel(modelName),
      maxRetries: 0,
      onError: ({ error }) => {
        capturedError = error;
      },
    });
    const stream = result.toDataStream({
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : String(err),
    });
    const reader = stream.getReader();
    const first = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout waiting for first token")), 15_000)
      ),
    ]);

    if (capturedError) {
      await reader.cancel().catch(() => {});
      throw capturedError;
    }

    if (first.done) {
      console.info(`[LLM] ${contextLabel} served by ${modelName} (empty)`);
      return { reader, first: null as Uint8Array | null, modelName };
    }

    const firstText = decoder.decode(first.value, { stream: true });
    if (firstText.startsWith("3:") && isRetryableModelError(firstText)) {
      await reader.cancel().catch(() => {});
      throw new Error(firstText);
    }

    console.info(`[LLM] ${contextLabel} served by ${modelName}`);
    return { reader, first: first.value, modelName };
  }

  let active;
  try {
    active = await openStream(primary);
  } catch (err) {
    if (!isRetryableModelError(err) || primary === fallback) {
      throw err;
    }
    console.warn(
      `[LLM] ${contextLabel} primary ${primary} failed (${err instanceof Error ? err.message : String(err)}), falling back to ${fallback}`
    );
    active = await openStream(fallback);
  }

  const { reader, first } = active;
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (first) controller.enqueue(first);
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Vercel-AI-Data-Stream": "v1",
      "X-LLM-Model": active.modelName,
    },
  });
}
