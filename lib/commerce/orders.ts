import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/src/db";
import {
  cartItems,
  carts,
  dishes,
  orderPreviews,
  orders,
  restaurants,
  users,
  type SnapshotItem,
} from "@/src/db/schema";
import {
  checkDishSafety,
  isHighValueOrder,
  isOverBudget,
  sanitizeName,
  tightenAllergens,
  tightenDiet,
} from "@/lib/guardrails";
import { computeEtaMinutes, computeTravelMinutes } from "./eta";
import { isRestaurantOpenNow } from "./time";
import { getUserEffectiveSafety } from "./restaurants";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

const PREVIEW_TTL_MS = 5 * 60 * 1000;

export function computeOrderStatus(
  placedAt: Date,
  cancelledAt: Date | null,
  _etaMinutes: number,
  now: Date = new Date()
): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const elapsedMin = (now.getTime() - placedAt.getTime()) / 60000;
  if (elapsedMin < 1) return "PLACED";
  if (elapsedMin < 3) return "ACCEPTED";
  if (elapsedMin < 10) return "PREPARING";
  if (elapsedMin < 20) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

export async function previewOrder(userId: string, now: Date = new Date()) {
  const { user, cart, effectiveDiet, effectiveAllergens } =
    await getUserEffectiveSafety(userId);

  if (!cart || !cart.restaurantId) {
    throw new Error("Your cart is empty.");
  }

  const rows = await db
    .select({
      dishId: dishes.id,
      dishName: dishes.name,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      price: dishes.price,
      prepMinutes: dishes.prepMinutes,
      quantity: cartItems.quantity,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    throw new Error("Your cart is empty.");
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId));

  if (!restaurant) {
    throw new Error("Restaurant not found.");
  }

  if (!isRestaurantOpenNow(restaurant.isOpen, restaurant.openHours, now)) {
    throw new Error(
      `Restaurant "${sanitizeName(restaurant.name)}" is currently closed.`
    );
  }

  const itemsSnapshot: SnapshotItem[] = [];
  let maxPrep = 0;

  for (const r of rows) {
    const safety = checkDishSafety(
      {
        name: r.dishName,
        vegType: r.vegType,
        jainFriendly: r.jainFriendly,
        allergens: r.allergens,
      },
      effectiveDiet,
      effectiveAllergens
    );
    if (!safety.safe) {
      throw new Error(
        safety.reason ?? `Dish "${r.dishName}" fails diet/allergen check.`
      );
    }
    if (r.prepMinutes > maxPrep) maxPrep = r.prepMinutes;
    itemsSnapshot.push({
      dishId: r.dishId,
      dishName: sanitizeName(r.dishName),
      vegType: r.vegType,
      jainFriendly: r.jainFriendly,
      allergens: r.allergens,
      price: r.price,
      quantity: r.quantity,
      lineTotal: r.price * r.quantity,
    });
  }

  const total = itemsSnapshot.reduce((acc, i) => acc + i.lineTotal, 0);
  const travelMinutes = computeTravelMinutes(
    restaurant.city,
    restaurant.lat,
    restaurant.lng
  );
  const etaMinutes = computeEtaMinutes(maxPrep, travelMinutes);
  const overBudget = isOverBudget(total, user.budget);
  const requiresHighValueConfirmation = isHighValueOrder(total);
  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);

  // Invalidate previous unconsumed previews for this user
  await db
    .update(orderPreviews)
    .set({ consumedAt: now })
    .where(
      and(eq(orderPreviews.userId, userId), isNull(orderPreviews.consumedAt))
    );

  const [preview] = await db
    .insert(orderPreviews)
    .values({
      userId,
      restaurantId: restaurant.id,
      itemsSnapshot,
      total,
      address: user.address,
      overBudget,
      requiresHighValueConfirmation,
      expiresAt,
    })
    .returning();

  return {
    confirmationId: preview.id,
    restaurantId: restaurant.id,
    restaurantName: sanitizeName(restaurant.name),
    items: itemsSnapshot,
    total,
    address: user.address,
    etaMinutes,
    overBudget,
    budget: user.budget ?? null,
    requiresHighValueConfirmation,
    expiresAt: preview.expiresAt.toISOString(),
  };
}

export interface PlaceOrderInput {
  confirmationId: string;
  highValueConfirmedTotal?: number;
  overBudgetAcknowledged?: boolean;
}

export async function placeOrder(
  userId: string,
  input: PlaceOrderInput,
  now: Date = new Date()
) {
  return db.transaction(async (tx) => {
    // Atomically consume preview if valid, unexpired, unconsumed, and owned by userId
    const [consumedPreview] = await tx
      .update(orderPreviews)
      .set({ consumedAt: now })
      .where(
        and(
          eq(orderPreviews.id, input.confirmationId),
          eq(orderPreviews.userId, userId),
          isNull(orderPreviews.consumedAt),
          gt(orderPreviews.expiresAt, now)
        )
      )
      .returning();

    if (!consumedPreview) {
      const [existing] = await tx
        .select()
        .from(orderPreviews)
        .where(eq(orderPreviews.id, input.confirmationId));
      if (!existing || existing.userId !== userId) {
        throw new Error("Invalid confirmation_id.");
      }
      if (existing.consumedAt) {
        throw new Error("Confirmation ID has already been used.");
      }
      if (existing.expiresAt <= now) {
        throw new Error(
          "Confirmation ID has expired. Please run preview_order again."
        );
      }
      throw new Error("Unable to consume confirmation ID.");
    }

    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user) throw new Error("User not found.");

    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, userId));
    if (!cart || cart.restaurantId !== consumedPreview.restaurantId) {
      throw new Error(
        "Cart has changed since preview_order. Please run preview_order again."
      );
    }

    const currentRows = await tx
      .select({
        dishId: dishes.id,
        dishName: dishes.name,
        vegType: dishes.vegType,
        jainFriendly: dishes.jainFriendly,
        allergens: dishes.allergens,
        price: dishes.price,
        prepMinutes: dishes.prepMinutes,
        quantity: cartItems.quantity,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (currentRows.length !== consumedPreview.itemsSnapshot.length) {
      throw new Error(
        "Cart items changed since preview_order. Please run preview_order again."
      );
    }

    const snapshotMap = new Map(
      consumedPreview.itemsSnapshot.map((i) => [i.dishId, i])
    );
    let currentTotal = 0;
    let maxPrep = 0;
    const effectiveDiet = tightenDiet(user.diet, cart.sessionDiet);
    const effectiveAllergens = tightenAllergens(
      user.allergens,
      cart.sessionAllergens
    );

    for (const r of currentRows) {
      const snap = snapshotMap.get(r.dishId);
      if (!snap || snap.quantity !== r.quantity || snap.price !== r.price) {
        throw new Error(
          "Cart contents or prices changed since preview_order. Please run preview_order again."
        );
      }
      const safety = checkDishSafety(
        {
          name: r.dishName,
          vegType: r.vegType,
          jainFriendly: r.jainFriendly,
          allergens: r.allergens,
        },
        effectiveDiet,
        effectiveAllergens
      );
      if (!safety.safe) {
        throw new Error(
          safety.reason ?? `Dish "${r.dishName}" violates safety rules.`
        );
      }
      if (r.prepMinutes > maxPrep) maxPrep = r.prepMinutes;
      currentTotal += r.price * r.quantity;
    }

    if (
      currentTotal !== consumedPreview.total ||
      user.address !== consumedPreview.address
    ) {
      throw new Error(
        "Order total or address changed since preview_order. Please run preview_order again."
      );
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, consumedPreview.restaurantId));
    if (!restaurant) throw new Error("Restaurant not found.");

    if (!isRestaurantOpenNow(restaurant.isOpen, restaurant.openHours, now)) {
      throw new Error(
        `Restaurant "${sanitizeName(restaurant.name)}" is currently closed.`
      );
    }

    if (isHighValueOrder(currentTotal)) {
      if (input.highValueConfirmedTotal !== currentTotal) {
        throw new Error(
          `Missing or mismatched highValueConfirmedTotal: orders above Rs 2000 require highValueConfirmedTotal=${currentTotal}.`
        );
      }
    }

    if (isOverBudget(currentTotal, user.budget)) {
      if (!input.overBudgetAcknowledged) {
        throw new Error(
          `Missing overBudgetAcknowledged=true: order total (${currentTotal}) exceeds your budget (${user.budget}).`
        );
      }
    }

    const travelMinutes = computeTravelMinutes(
      restaurant.city,
      restaurant.lat,
      restaurant.lng
    );
    const etaMinutes = computeEtaMinutes(maxPrep, travelMinutes);

    const [order] = await tx
      .insert(orders)
      .values({
        userId,
        restaurantId: restaurant.id,
        itemsSnapshot: consumedPreview.itemsSnapshot,
        total: currentTotal,
        address: user.address,
        etaMinutes,
        placedAt: now,
      })
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return {
      orderId: order.id,
      restaurantId: restaurant.id,
      restaurantName: sanitizeName(restaurant.name),
      items: order.itemsSnapshot,
      total: order.total,
      address: order.address,
      etaMinutes: order.etaMinutes,
      status: computeOrderStatus(order.placedAt, order.cancelledAt, order.etaMinutes, now),
      placedAt: order.placedAt.toISOString(),
    };
  });
}

export async function trackOrder(
  userId: string,
  orderId: string,
  now: Date = new Date()
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));

  if (!order) {
    throw new Error("Order not found.");
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, order.restaurantId));

  return {
    orderId: order.id,
    restaurantId: order.restaurantId,
    restaurantName: restaurant ? sanitizeName(restaurant.name) : order.restaurantId,
    items: order.itemsSnapshot,
    total: order.total,
    address: order.address,
    etaMinutes: order.etaMinutes,
    status: computeOrderStatus(
      order.placedAt,
      order.cancelledAt,
      order.etaMinutes,
      now
    ),
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
  };
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  now: Date = new Date()
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));

  if (!order) {
    throw new Error("Order not found.");
  }

  const status = computeOrderStatus(
    order.placedAt,
    order.cancelledAt,
    order.etaMinutes,
    now
  );

  if (status === "CANCELLED") {
    throw new Error("Order is already cancelled.");
  }
  if (status !== "PLACED" && status !== "ACCEPTED") {
    throw new Error(
      `Order cannot be cancelled in status ${status}. Cancellation is only allowed while PLACED or ACCEPTED.`
    );
  }

  const [updated] = await db
    .update(orders)
    .set({ cancelledAt: now })
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .returning();

  return {
    orderId: updated.id,
    status: "CANCELLED" as OrderStatus,
    cancelledAt: updated.cancelledAt!.toISOString(),
  };
}

export async function getLatestPendingPreview(
  userId: string,
  now: Date = new Date()
) {
  const [preview] = await db
    .select()
    .from(orderPreviews)
    .where(
      and(
        eq(orderPreviews.userId, userId),
        isNull(orderPreviews.consumedAt),
        gt(orderPreviews.expiresAt, now)
      )
    )
    .orderBy(desc(orderPreviews.createdAt))
    .limit(1);

  return preview ?? null;
}

export async function markPreviewShown(previewId: string) {
  await db
    .update(orderPreviews)
    .set({ previewShownToUser: true })
    .where(eq(orderPreviews.id, previewId));
}

export async function markHighValueFirstConfirmed(previewId: string) {
  await db
    .update(orderPreviews)
    .set({ highValueFirstConfirmed: true })
    .where(eq(orderPreviews.id, previewId));
}
