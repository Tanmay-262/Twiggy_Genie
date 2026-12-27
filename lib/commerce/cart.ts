import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/src/db";
import {
  cartItems,
  carts,
  dishes,
  orderPreviews,
  restaurants,
  type DietType,
} from "@/src/db/schema";
import {
  checkDishSafety,
  sanitizeName,
  tightenAllergens,
  tightenDiet,
} from "@/lib/guardrails";
import { isRestaurantOpenNow } from "./time";
import { getUserEffectiveSafety } from "./restaurants";

export async function invalidateActivePreviews(userId: string) {
  await db
    .update(orderPreviews)
    .set({ consumedAt: new Date() })
    .where(
      and(eq(orderPreviews.userId, userId), isNull(orderPreviews.consumedAt))
    );
}

export async function getOrCreateCart(userId: string) {
  const [existing] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId));
  if (existing) return existing;

  const [created] = await db
    .insert(carts)
    .values({ userId, sessionAllergens: [] })
    .returning();
  return created;
}

export async function tightenSessionRestrictions(
  userId: string,
  restrictions: { diet?: DietType; allergens?: string[]; isVeganRequest?: boolean }
) {
  const cart = await getOrCreateCart(userId);
  const { user } = await getUserEffectiveSafety(userId);

  const nextDiet = tightenDiet(
    tightenDiet(user.diet, cart.sessionDiet),
    restrictions.diet
  );
  const extraVeganAllergens = restrictions.isVeganRequest
    ? ["dairy", "egg"]
    : [];
  const nextAllergens = tightenAllergens(cart.sessionAllergens, [
    ...(restrictions.allergens ?? []),
    ...extraVeganAllergens,
  ]);

  await db
    .update(carts)
    .set({
      sessionDiet: nextDiet,
      sessionAllergens: nextAllergens,
      veganNotice: cart.veganNotice || Boolean(restrictions.isVeganRequest),
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  await invalidateActivePreviews(userId);
}

export async function addToCart(
  userId: string,
  dishId: string,
  quantity: number,
  now: Date = new Date(),
  options?: { excludeAllergens?: string[]; diet?: DietType }
) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new Error("Quantity must be an integer between 0 and 50.");
  }

  if (options?.excludeAllergens?.length || options?.diet) {
    await tightenSessionRestrictions(userId, {
      allergens: options.excludeAllergens,
      diet: options.diet,
    });
  }

  const cart = await getOrCreateCart(userId);
  const { effectiveDiet, effectiveAllergens } =
    await getUserEffectiveSafety(userId);

  if (quantity === 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));

    const remaining = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (remaining.length === 0) {
      await db
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cart.id));
    }
    await invalidateActivePreviews(userId);
    return viewCart(userId);
  }

  const [dish] = await db.select().from(dishes).where(eq(dishes.id, dishId));
  if (!dish) {
    throw new Error(`Dish ${dishId} not found.`);
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId));
  if (!restaurant) {
    throw new Error(`Restaurant ${dish.restaurantId} not found.`);
  }

  if (!isRestaurantOpenNow(restaurant.isOpen, restaurant.openHours, now)) {
    throw new Error(
      `Restaurant "${sanitizeName(restaurant.name)}" is currently closed and cannot take orders.`
    );
  }

  const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
  if (!safety.safe) {
    throw new Error(safety.reason ?? "Dish violates diet or allergen rules.");
  }

  if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
    const existingItems = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));
    if (existingItems.length > 0) {
      throw new Error(
        `Cart already has items from restaurant ${cart.restaurantId}. Remove those items (quantity 0) before adding from ${restaurant.id}.`
      );
    }
  }

  await db
    .update(carts)
    .set({ restaurantId: restaurant.id, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  await db
    .insert(cartItems)
    .values({ cartId: cart.id, dishId: dish.id, quantity })
    .onConflictDoUpdate({
      target: [cartItems.cartId, cartItems.dishId],
      set: { quantity },
    });

  await invalidateActivePreviews(userId);
  return viewCart(userId);
}

export async function viewCart(userId: string) {
  const cart = await getOrCreateCart(userId);
  const { user, effectiveDiet, effectiveAllergens } =
    await getUserEffectiveSafety(userId);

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

  let restaurantInfo: { id: string; name: string; city: string } | null = null;
  if (cart.restaurantId && rows.length > 0) {
    const [rest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId));
    if (rest) {
      restaurantInfo = {
        id: rest.id,
        name: sanitizeName(rest.name),
        city: rest.city,
      };
    }
  }

  const items = rows.map((r) => ({
    dishId: r.dishId,
    dishName: sanitizeName(r.dishName),
    vegType: r.vegType,
    jainFriendly: r.jainFriendly,
    allergens: r.allergens,
    price: r.price,
    quantity: r.quantity,
    lineTotal: r.price * r.quantity,
  }));

  const subtotal = items.reduce((acc, item) => acc + item.lineTotal, 0);

  return {
    restaurant: restaurantInfo,
    items,
    subtotal,
    effectiveDiet,
    effectiveAllergens,
    budget: user.budget ?? null,
    address: user.address,
  };
}
