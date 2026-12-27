import { createDataStreamResponse, type CoreMessage } from "ai";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { carts, orderPreviews, users } from "@/src/db/schema";
import { mintShortLivedChatToken } from "@/lib/auth/crypto";
import { authenticateMcpBearer, getSessionUserId } from "@/lib/auth/session";
import {
  getLatestPendingPreview,
  markHighValueFirstConfirmed,
  markPreviewShown,
  tightenSessionRestrictions,
} from "@/lib/commerce";
import {
  extractChatRestrictions,
  isClearYes,
} from "@/lib/guardrails";
import { callMcpTool } from "@/lib/mcp/client";
import { createGenieMcpTools } from "@/lib/agent/tools";
import { streamTextWithFallback } from "@/lib/agent/stream";
import { buildGenieSystemPrompt } from "@/lib/agent/prompt";

export const maxDuration = 60;

function getMcpUrl(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    "localhost:3000";
  return `${proto}://${host}/mcp`;
}

function getLatestUserText(messages: CoreMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") {
      if (typeof m.content === "string") return m.content;
      if (Array.isArray(m.content)) {
        return m.content
          .map((p) => (p.type === "text" ? p.text : ""))
          .join(" ");
      }
    }
  }
  return "";
}

export async function POST(req: Request) {
  let userId = await getSessionUserId();
  if (!userId) {
    userId = await authenticateMcpBearer(req.headers.get("authorization"));
  }
  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await req.json();
  const messages = (body.messages ?? []) as CoreMessage[];
  const latestText = getLatestUserText(messages);
  const mcpUrl = getMcpUrl(req);
  const shortToken = mintShortLivedChatToken(userId);

  // 1. Tighten any restrictions stated in chat on server-side cart/session
  const extracted = extractChatRestrictions(latestText);
  if (
    extracted.allergens.length > 0 ||
    extracted.diet ||
    extracted.isVeganRequest
  ) {
    await tightenSessionRestrictions(userId, {
      allergens: extracted.allergens,
      diet: extracted.diet,
      isVeganRequest: extracted.isVeganRequest,
    });
  }

  // 2. Check if preview was the last thing shown AND user replied with a clear "yes"
  const pendingPreview = await getLatestPendingPreview(userId);
  if (pendingPreview && pendingPreview.previewShownToUser && isClearYes(latestText)) {
    // High-value (> Rs 2000) requires a SECOND explicit confirmation
    if (
      pendingPreview.requiresHighValueConfirmation &&
      !pendingPreview.highValueFirstConfirmed
    ) {
      await markHighValueFirstConfirmed(pendingPreview.id);
      const budgetNote = pendingPreview.overBudget
        ? " and exceeds your budget"
        : "";
      const promptMsg = `This order total is **₹${pendingPreview.total}** (above ₹2,000${budgetNote}). Please reply **"yes"** or **"confirm"** one more time to place the order for ₹${pendingPreview.total}.`;

      const res = createDataStreamResponse({
        execute: async (dataStream) => {
          dataStream.writeMessageAnnotation({ model: "app-guardrail" });
          dataStream.write(`0:${JSON.stringify(promptMsg)}\n`);
        },
      });
      res.headers.set("X-LLM-Model", "app-guardrail");
      return res;
    }

    // App code executes place_order via /mcp (never from LLM)
    const placeRes = await callMcpTool<{
      orderId: string;
      restaurantName: string;
      total: number;
      etaMinutes: number;
      status: string;
      address: string;
    }>(mcpUrl, shortToken, "place_order", {
      confirmation_id: pendingPreview.id,
      ...(pendingPreview.requiresHighValueConfirmation
        ? { high_value_confirmed_total: pendingPreview.total }
        : {}),
      ...(pendingPreview.overBudget ? { over_budget_acknowledged: true } : {}),
    });

    const res = createDataStreamResponse({
      execute: async (dataStream) => {
        dataStream.writeMessageAnnotation({
          model: "app-place-order",
          orderPlaced: placeRes.ok && placeRes.data ? placeRes.data : null,
        });
        const text = placeRes.ok && placeRes.data
          ? `Order **#${placeRes.data.orderId.slice(0, 8)}** placed at **${placeRes.data.restaurantName}** for **₹${placeRes.data.total}**! Status: **${placeRes.data.status}** (ETA ~${placeRes.data.etaMinutes} mins to ${placeRes.data.address}).`
          : `Could not place order: ${placeRes.errorText}`;
        dataStream.write(`0:${JSON.stringify(text)}\n`);
      },
    });
    res.headers.set("X-LLM-Model", "app-place-order");
    return res;
  }

  // If user did NOT send a clear yes, clear previewShownToUser so stale previews can't be confirmed later
  if (pendingPreview?.previewShownToUser) {
    await db
      .update(orderPreviews)
      .set({ previewShownToUser: false })
      .where(eq(orderPreviews.id, pendingPreview.id));
  }

  // 3. Load user profile + cart veganNotice for system prompt
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) {
    return new Response(JSON.stringify({ error: "User not found" }), {
      status: 404,
    });
  }
  const [cart] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId));

  const systemPrompt = buildGenieSystemPrompt({
    name: user.name,
    city: user.city,
    address: user.address,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget ?? null,
    veganNotice: cart?.veganNotice || extracted.isVeganRequest,
  });

  let createdPreviewId: string | null = null;
  const tools = createGenieMcpTools({
    mcpUrl,
    bearerToken: shortToken,
    onPreviewCreated: (id) => {
      createdPreviewId = id;
    },
  });

  return streamTextWithFallback(
    {
      system: systemPrompt,
      messages,
      tools,
      maxSteps: 10,
      onFinish: async () => {
        if (createdPreviewId) {
          await markPreviewShown(createdPreviewId);
        }
      },
    },
    "chat"
  );
}
