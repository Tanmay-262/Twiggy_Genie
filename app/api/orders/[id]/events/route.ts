import { getSessionUserId } from "@/lib/auth/session";
import { trackOrder } from "@/lib/commerce";

export const maxDuration = 55;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      // Close before Vercel maxDuration (55s) so EventSource reconnects cleanly
      const MAX_STREAM_MS = 45_000;

      const sendEvent = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      try {
        while (!req.signal.aborted) {
          const order = await trackOrder(userId, id);
          sendEvent("status", order);

          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            sendEvent("done", order);
            break;
          }

          if (Date.now() - startedAt >= MAX_STREAM_MS) {
            sendEvent("reconnect", { reason: "refresh_before_timeout" });
            break;
          }

          await new Promise((r) => setTimeout(r, 3000));
        }
      } catch (err) {
        sendEvent("error", {
          error: err instanceof Error ? err.message : "Stream error",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
