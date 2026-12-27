import { createDataStreamResponse, streamText } from "ai";
import {
  createLanguageModel,
  getFallbackModelName,
  getPrimaryModelName,
  isRetryableModelError,
} from "./model";

type StreamTextParams = Omit<Parameters<typeof streamText>[0], "model">;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

  let active: {
    reader: ReadableStreamDefaultReader<Uint8Array>;
    first: Uint8Array | null;
    modelName: string;
  } | null = null;

  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: primary, delayMs: 0 },
    ...(fallback !== primary
      ? [
          { model: fallback, delayMs: 0 },
          { model: fallback, delayMs: 2500 },
          { model: fallback, delayMs: 5000 },
        ]
      : [{ model: primary, delayMs: 2500 }]),
  ];

  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);
    try {
      active = await openStream(attempt.model);
      break;
    } catch (err) {
      if (!isRetryableModelError(err)) {
        throw err;
      }
      console.warn(
        `[LLM] ${contextLabel} model ${attempt.model} failed (${err instanceof Error ? err.message : String(err)})`
      );
    }
  }

  if (!active) {
    const busyMsg =
      "Genie is busy right now due to high demand. Please try again in a few seconds.";
    const res = createDataStreamResponse({
      execute: async (dataStream) => {
        dataStream.write(`0:${JSON.stringify(busyMsg)}\n`);
      },
    });
    res.headers.set("X-LLM-Model", "busy");
    return res;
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
