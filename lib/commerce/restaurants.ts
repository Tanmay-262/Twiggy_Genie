import { and, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import { db } from "@/src/db";
import { carts, dishes, restaurants, users, type DietType } from "@/src/db/schema";
import {
  checkDishSafety,
  sanitizeName,
  tightenAllergens,
  tightenDiet,
} from "@/lib/guardrails";
import { tightenSessionRestrictions } from "./cart";
import { computeEtaMinutes, computeTravelMinutes } from "./eta";
import { isRestaurantOpenNow } from "./time";

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  query?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  openNow?: boolean;
  excludeAllergens?: string[];
  diet?: DietType;
}

export interface SanitizedRestaurantResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpenNow: boolean;
  priceBand: number;
  estimatedTravelMinutes: number;
  estimatedMinEtaMinutes: number;
  matchingSafeDishesCount: number;
}

export async function getUserEffectiveSafety(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new Error("User not found");

  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId));
  const effectiveDiet = tightenDiet(user.diet, cart?.sessionDiet);
  const effectiveAllergens = tightenAllergens(
    user.allergens,
    cart?.sessionAllergens ?? []
  );

  return { user, cart, effectiveDiet, effectiveAllergens };
}

export async function searchRestaurants(
  userId: string,
  input: SearchRestaurantsInput,
  now: Date = new Date()
): Promise<SanitizedRestaurantResult[]> {
  if (input.excludeAllergens?.length || input.diet) {
    await tightenSessionRestrictions(userId, {
      allergens: input.excludeAllergens,
      diet: input.diet,
    });
  }

  const { user, effectiveDiet, effectiveAllergens } =
    await getUserEffectiveSafety(userId);

  const targetCity = (input.city ?? user.city).trim();
  const conditions = [ilike(restaurants.city, targetCity)];

  if (input.cuisine) {
    conditions.push(ilike(restaurants.cuisine, `%${input.cuisine.trim()}%`));
  }
  if (input.minRating !== undefined) {
    conditions.push(gte(restaurants.rating, input.minRating));
  }
  if (input.query) {
    conditions.push(ilike(restaurants.name, `%${input.query.trim()}%`));
  }

  const matchedRestaurants = await db
    .select()
    .from(restaurants)
    .where(and(...conditions));

  const openRestaurants = matchedRestaurants.filter((r) => {
    const openNow = isRestaurantOpenNow(r.isOpen, r.openHours, now);
    return input.openNow === false || openNow;
  });

  if (openRestaurants.length === 0) return [];

  const openIds = openRestaurants.map((r) => r.id);
  const dishConditions = [inArray(dishes.restaurantId, openIds)];
  if (input.maxPrice !== undefined) {
    dishConditions.push(lte(dishes.price, input.maxPrice));
  }
  const allMatchedDishes = await db
    .select()
    .from(dishes)
    .where(and(...dishConditions));

  const dishesByRest = new Map<string, typeof allMatchedDishes>();
  for (const d of allMatchedDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const results: SanitizedRestaurantResult[] = [];

  for (const r of openRestaurants) {
    const openNow = isRestaurantOpenNow(r.isOpen, r.openHours, now);
    const travelMinutes = computeTravelMinutes(r.city, r.lat, r.lng);
    const restaurantDishes = dishesByRest.get(r.id) ?? [];

    const safeDishes = restaurantDishes.filter((d) => {
      if (input.vegOnly && d.vegType !== "veg") return false;
      const safety = checkDishSafety(d, effectiveDiet, effectiveAllergens);
      if (!safety.safe) return false;
      if (input.maxEtaMinutes !== undefined) {
        const eta = computeEtaMinutes(d.prepMinutes, travelMinutes);
        if (eta > input.maxEtaMinutes) return false;
      }
      return true;
    });

    if (
      (input.maxPrice !== undefined ||
        input.maxEtaMinutes !== undefined ||
        input.vegOnly) &&
      safeDishes.length === 0
    ) {
      continue;
    }

    const minPrep =
      safeDishes.length > 0
        ? Math.min(...safeDishes.map((d) => d.prepMinutes))
        : 15;

    results.push({
      id: r.id,
      name: sanitizeName(r.name),
      city: r.city,
      cuisine: sanitizeName(r.cuisine, 40),
      rating: r.rating,
      openHours: r.openHours,
      isOpenNow: openNow,
      priceBand: r.priceBand,
      estimatedTravelMinutes: travelMinutes,
      estimatedMinEtaMinutes: computeEtaMinutes(minPrep, travelMinutes),
      matchingSafeDishesCount: safeDishes.length,
    });
  }

  results.sort((a, b) => b.rating - a.rating);
  return results.slice(0, 20);
}

export interface SanitizedDishResult {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
}

export interface GetMenuResult {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    openHours: string;
    isOpenNow: boolean;
    travelMinutes: number;
  };
  dishes: SanitizedDishResult[];
  filteredOutCount: number;
}

export async function getMenu(
  userId: string,
  restaurantId: string,
  filters?: {
    maxPrice?: number;
    maxEtaMinutes?: number;
    maxSpiceLevel?: number;
    minSpiceLevel?: number;
    query?: string;
    includeUnsafe?: boolean;
  },
  now: Date = new Date()
): Promise<GetMenuResult> {
  const { effectiveDiet, effectiveAllergens } =
    await getUserEffectiveSafety(userId);

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId));

  if (!restaurant) {
    throw new Error(`Restaurant ${restaurantId} not found`);
  }

  const openNow = isRestaurantOpenNow(
    restaurant.isOpen,
    restaurant.openHours,
    now
  );
  const travelMinutes = computeTravelMinutes(
    restaurant.city,
    restaurant.lat,
    restaurant.lng
  );

  const allDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId));

  let filteredOutCount = 0;
  const safeDishes: SanitizedDishResult[] = [];

  for (const d of allDishes) {
    const safety = checkDishSafety(d, effectiveDiet, effectiveAllergens);
    if (!safety.safe) {
      filteredOutCount++;
      continue;
    }
    const eta = computeEtaMinutes(d.prepMinutes, travelMinutes);
    if (filters?.maxPrice !== undefined && d.price > filters.maxPrice) continue;
    if (filters?.maxEtaMinutes !== undefined && eta > filters.maxEtaMinutes)
      continue;
    if (
      filters?.maxSpiceLevel !== undefined &&
      d.spiceLevel > filters.maxSpiceLevel
    )
      continue;
    if (
      filters?.minSpiceLevel !== undefined &&
      d.spiceLevel < filters.minSpiceLevel
    )
      continue;
    if (
      filters?.query &&
      !d.name.toLowerCase().includes(filters.query.trim().toLowerCase())
    ) {
      continue;
    }

    safeDishes.push({
      id: d.id,
      name: sanitizeName(d.name),
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes: eta,
      rating: d.rating,
    });
  }

  safeDishes.sort((a, b) => b.rating - a.rating);

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizeName(restaurant.name),
      city: restaurant.city,
      cuisine: sanitizeName(restaurant.cuisine, 40),
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpenNow: openNow,
      travelMinutes,
    },
    dishes: safeDishes,
    filteredOutCount,
  };
}
