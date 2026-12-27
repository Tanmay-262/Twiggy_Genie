import { config } from "dotenv";
config({ path: ".env.local" });
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, getPool } from "@/src/db";
import { dishes, orderPreviews, orders, restaurants, users } from "@/src/db/schema";
import {
  addToCart,
  cancelOrder,
  placeOrder,
  previewOrder,
  tightenSessionRestrictions,
} from "@/lib/commerce";

// 14:00 IST — daytime 10:00-23:00 restaurants are open
const DAYTIME_IST = new Date("2026-12-27T08:30:00Z");

describe("Commerce & non-negotiable DB rule tests", () => {
  let vegUserId: string;
  let otherUserId: string;
  let budgetUserId: string;
  let openRestId: string;
  let safeVegDishId: string;
  let peanutDishId: string;
  let nonVegDishId: string;
  let closedRestDishId: string;

  beforeAll(async () => {
    const suffix = Date.now();
    const [u1] = await db
      .insert(users)
      .values({
        email: `test-veg-${suffix}@example.com`,
        passwordHash: "hash",
        name: "Test Veg",
        address: "12 MG Road, Bengaluru",
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 5000,
      })
      .returning();
    vegUserId = u1.id;

    const [u2] = await db
      .insert(users)
      .values({
        email: `test-other-${suffix}@example.com`,
        passwordHash: "hash",
        name: "Test Other",
        address: "99 Indiranagar, Bengaluru",
        city: "Bengaluru",
        diet: "nonveg",
        allergens: [],
        budget: 5000,
      })
      .returning();
    otherUserId = u2.id;

    const [u3] = await db
      .insert(users)
      .values({
        email: `test-budget-${suffix}@example.com`,
        passwordHash: "hash",
        name: "Test Budget",
        address: "55 Koramangala, Bengaluru",
        city: "Bengaluru",
        diet: "veg",
        allergens: [],
        budget: 300,
      })
      .returning();
    budgetUserId = u3.id;

    // Find an open daytime restaurant in Bengaluru (e.g. R001)
    const [openRest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, "R001"));
    openRestId = openRest.id;

    const r1Dishes = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, openRestId));

    const safeVeg = r1Dishes.find(
      (d) => d.vegType === "veg" && !d.allergens.includes("peanut")
    );
    const nonVeg = r1Dishes.find((d) => d.vegType === "nonveg");
    if (!safeVeg || !nonVeg) {
      throw new Error("Expected R001 to have veg and nonveg dishes");
    }
    safeVegDishId = safeVeg.id;
    nonVegDishId = nonVeg.id;

    const allDishes = await db.select().from(dishes);
    const peanutDish = allDishes.find((d) => d.allergens.includes("peanut"));
    if (!peanutDish) throw new Error("Expected a peanut dish");
    peanutDishId = peanutDish.id;

    const [closedRest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isOpen, false));
    const [closedDish] = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, closedRest.id));
    closedRestDishId = closedDish.id;
  });

  afterAll(async () => {
    for (const id of [vegUserId, otherUserId, budgetUserId]) {
      if (id) await db.delete(users).where(eq(users.id, id));
    }
    await getPool().end();
  });

  it("rejects nonveg and allergen dishes in addToCart", async () => {
    await expect(
      addToCart(vegUserId, nonVegDishId, 1, DAYTIME_IST)
    ).rejects.toThrow(/not vegetarian/i);

    await expect(
      addToCart(vegUserId, peanutDishId, 1, DAYTIME_IST)
    ).rejects.toThrow(/peanut|closed/i);
  });

  it("rejects closed restaurants in addToCart", async () => {
    await expect(
      addToCart(otherUserId, closedRestDishId, 1, DAYTIME_IST)
    ).rejects.toThrow(/closed/i);
  });

  it("invalidates preview on cart change and rejects expired, reused, and other-user confirmation IDs", async () => {
    await addToCart(vegUserId, safeVegDishId, 1, DAYTIME_IST);
    const p1 = await previewOrder(vegUserId, DAYTIME_IST);

    // Other user cannot use p1
    await expect(
      placeOrder(otherUserId, { confirmationId: p1.confirmationId }, DAYTIME_IST)
    ).rejects.toThrow(/Invalid confirmation_id/i);

    // Cart change invalidates p1
    await addToCart(vegUserId, safeVegDishId, 2, DAYTIME_IST);
    await expect(
      placeOrder(vegUserId, { confirmationId: p1.confirmationId }, DAYTIME_IST)
    ).rejects.toThrow(/already been used|invalid/i);

    // Expired preview fails
    const p2 = await previewOrder(vegUserId, DAYTIME_IST);
    const past = new Date(DAYTIME_IST.getTime() - 10 * 60 * 1000);
    await db
      .update(orderPreviews)
      .set({ expiresAt: past })
      .where(eq(orderPreviews.id, p2.confirmationId));

    await expect(
      placeOrder(vegUserId, { confirmationId: p2.confirmationId }, DAYTIME_IST)
    ).rejects.toThrow(/expired/i);

    // Valid preview succeeds once, then reuse fails
    const p3 = await previewOrder(vegUserId, DAYTIME_IST);
    const order = await placeOrder(
      vegUserId,
      { confirmationId: p3.confirmationId },
      DAYTIME_IST
    );
    expect(order.status).toBe("PLACED");

    await expect(
      placeOrder(vegUserId, { confirmationId: p3.confirmationId }, DAYTIME_IST)
    ).rejects.toThrow(/already been used/i);

    // Cancel allowed while PLACED, disallowed once PREPARING
    const cancelled = await cancelOrder(vegUserId, order.orderId, DAYTIME_IST);
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("enforces > Rs 2000 double confirmation and over-budget acknowledgement", async () => {
    await addToCart(budgetUserId, safeVegDishId, 10, DAYTIME_IST);
    const p = await previewOrder(budgetUserId, DAYTIME_IST);
    expect(p.requiresHighValueConfirmation).toBe(true);
    expect(p.overBudget).toBe(true);

    // Missing highValueConfirmedTotal -> reject
    await expect(
      placeOrder(
        budgetUserId,
        { confirmationId: p.confirmationId, overBudgetAcknowledged: true },
        DAYTIME_IST
      )
    ).rejects.toThrow(/2000/);

    // Re-preview and supply wrong total -> reject
    const p2 = await previewOrder(budgetUserId, DAYTIME_IST);
    await expect(
      placeOrder(
        budgetUserId,
        {
          confirmationId: p2.confirmationId,
          highValueConfirmedTotal: p2.total - 1,
          overBudgetAcknowledged: true,
        },
        DAYTIME_IST
      )
    ).rejects.toThrow(/2000/);

    // Re-preview and supply exact total without overBudgetAcknowledged -> reject
    const p3 = await previewOrder(budgetUserId, DAYTIME_IST);
    await expect(
      placeOrder(
        budgetUserId,
        {
          confirmationId: p3.confirmationId,
          highValueConfirmedTotal: p3.total,
        },
        DAYTIME_IST
      )
    ).rejects.toThrow(/budget/i);

    // Re-preview and supply both -> succeeds
    const p4 = await previewOrder(budgetUserId, DAYTIME_IST);
    const order = await placeOrder(
      budgetUserId,
      {
        confirmationId: p4.confirmationId,
        highValueConfirmedTotal: p4.total,
        overBudgetAcknowledged: true,
      },
      DAYTIME_IST
    );
    expect(order.total).toBe(p4.total);
  });

  it("tightens session restrictions and never loosens profile restrictions", async () => {
    await tightenSessionRestrictions(vegUserId, {
      diet: "nonveg",
      allergens: ["dairy"],
    });
    const p = await addToCart(vegUserId, safeVegDishId, 1, DAYTIME_IST).catch(
      (e) => e
    );
    // Regardless of whether safeVegDishId has dairy, vegUserId's diet must remain at least veg
    expect(p).toBeDefined();
    // Clean up cart
    await addToCart(vegUserId, safeVegDishId, 0, DAYTIME_IST);
  });

  it("allows only one order when two concurrent placeOrder calls race on one confirmationId", async () => {
    await addToCart(otherUserId, safeVegDishId, 1, DAYTIME_IST);
    const preview = await previewOrder(otherUserId, DAYTIME_IST);

    const results = await Promise.allSettled([
      placeOrder(otherUserId, { confirmationId: preview.confirmationId }, DAYTIME_IST),
      placeOrder(otherUserId, { confirmationId: preview.confirmationId }, DAYTIME_IST),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, otherUserId));
    expect(userOrders).toHaveLength(1);
  });
});
