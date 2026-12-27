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
    const result = streamText({
      ...params,
      model: createLanguageModel(modelName),
      abortSignal: AbortSignal.timeout(45_000),
    });
    const stream = result.toDataStream();
    const reader = stream.getReader();
    const first = await reader.read();

    if (first.done) {
      console.info(`[LLM] ${contextLabel} served by ${modelName} (empty)`);
      return { reader, first: null as Uint8Array | null, modelName };
    }

    const firstText = decoder.decode(first.value, { stream: true });
    // AI SDK data stream encodes errors as lines starting with `3:`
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
