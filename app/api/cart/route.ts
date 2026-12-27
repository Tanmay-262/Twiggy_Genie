import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/src/db";
import { orders } from "@/src/db/schema";
import { getSessionUserId } from "@/lib/auth/session";
import {
  computeOrderStatus,
  getLatestPendingPreview,
  viewCart,
} from "@/lib/commerce";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cart = await viewCart(userId);
  const preview = await getLatestPendingPreview(userId);
  const [latestOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(1);

  return NextResponse.json({
    cart,
    pendingPreview: preview
      ? {
          id: preview.id,
          total: preview.total,
          overBudget: preview.overBudget,
          requiresHighValueConfirmation:
            preview.requiresHighValueConfirmation,
          expiresAt: preview.expiresAt.toISOString(),
        }
      : null,
    latestOrder: latestOrder
      ? {
          orderId: latestOrder.id,
          status: computeOrderStatus(
            latestOrder.placedAt,
            latestOrder.cancelledAt,
            latestOrder.etaMinutes
          ),
        }
      : null,
  });
}
