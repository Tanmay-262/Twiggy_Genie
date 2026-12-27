import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  tightenSessionRestrictions,
  trackOrder,
  viewCart,
} from "@/lib/commerce";
import type { DietType } from "@/src/db/schema";

function okResult<T extends Record<string, unknown>>(data: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

function mapToolDiet(
  diet?: "veg" | "jain" | "eggetarian" | "nonveg" | "vegan"
): { diet?: DietType; isVegan?: boolean } {
  if (!diet) return {};
  if (diet === "vegan") {
    return { diet: "veg", isVegan: true };
  }
  return { diet };
}

export function createTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  // 1. search_restaurants
  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search open restaurants in a city by cuisine, price, rating, and ETA. Automatically enforces user diet and allergen safety. Optional exclude_allergens and diet tighten session restrictions server-side.",
      inputSchema: {
        city: z.string().optional(),
        cuisine: z.string().optional(),
        query: z.string().optional(),
        veg_only: z.boolean().optional(),
        max_price: z.number().int().positive().optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta_minutes: z.number().int().positive().optional(),
        open_now: z.boolean().optional(),
        exclude_allergens: z.array(z.string()).optional(),
        diet: z
          .enum(["veg", "jain", "eggetarian", "nonveg", "vegan"])
          .optional(),
      },
      outputSchema: {
        restaurants: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            rating: z.number(),
            openHours: z.string(),
            isOpenNow: z.boolean(),
            priceBand: z.number(),
            estimatedTravelMinutes: z.number(),
            estimatedMinEtaMinutes: z.number(),
            matchingSafeDishesCount: z.number(),
          })
        ),
        veganNotice: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const mapped = mapToolDiet(args.diet);
        if (mapped.isVegan) {
          await tightenSessionRestrictions(userId, {
            diet: "veg",
            allergens: ["dairy", "egg", ...(args.exclude_allergens ?? [])],
            isVeganRequest: true,
          });
        }
        const results = await searchRestaurants(userId, {
          city: args.city,
          cuisine: args.cuisine,
          query: args.query,
          vegOnly: args.veg_only,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          maxEtaMinutes: args.max_eta_minutes,
          openNow: args.open_now,
          excludeAllergens: args.exclude_allergens,
          diet: mapped.diet,
        });
        return okResult({
          restaurants: results,
          ...(mapped.isVegan
            ? {
                veganNotice:
                  "Dataset does not explicitly certify 100% vegan dishes; tightened to vegetarian excluding dairy and egg, but trace animal ingredients cannot be guaranteed.",
              }
            : {}),
        });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    "get_menu",
    {
      description:
        "Get safe menu dishes for a restaurant (filtered by user diet and allergens).",
      inputSchema: {
        restaurant_id: z.string().describe("Restaurant ID, e.g. R001"),
        max_price: z.number().int().positive().optional(),
        max_eta_minutes: z.number().int().positive().optional(),
        max_spice_level: z.number().int().min(0).max(5).optional(),
        min_spice_level: z.number().int().min(0).max(5).optional(),
        query: z.string().optional(),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          rating: z.number(),
          openHours: z.string(),
          isOpenNow: z.boolean(),
          travelMinutes: z.number(),
        }),
        dishes: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            spiceLevel: z.number(),
            allergens: z.array(z.string()),
            price: z.number(),
            prepMinutes: z.number(),
            etaMinutes: z.number(),
            rating: z.number(),
          })
        ),
        filteredOutCount: z.number(),
      },
    },
    async (args) => {
      try {
        const res = await getMenu(userId, args.restaurant_id, {
          maxPrice: args.max_price,
          maxEtaMinutes: args.max_eta_minutes,
          maxSpiceLevel: args.max_spice_level,
          minSpiceLevel: args.min_spice_level,
          query: args.query,
        });
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    "add_to_cart",
    {
      description:
        "Set item quantity in cart (quantity=0 removes item). Enforces single-restaurant cart, open hours, diet, and allergens. Optional exclude_allergens and diet tighten session restrictions.",
      inputSchema: {
        dish_id: z.string().describe("Dish ID, e.g. D0001"),
        quantity: z
          .number()
          .int()
          .min(0)
          .max(50)
          .describe("Desired quantity (0 removes the dish from cart)"),
        exclude_allergens: z.array(z.string()).optional(),
        diet: z
          .enum(["veg", "jain", "eggetarian", "nonveg", "vegan"])
          .optional(),
      },
      outputSchema: {
        restaurant: z
          .object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
          })
          .nullable(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            allergens: z.array(z.string()),
            price: z.number(),
            quantity: z.number(),
            lineTotal: z.number(),
          })
        ),
        subtotal: z.number(),
        effectiveDiet: z.string(),
        effectiveAllergens: z.array(z.string()),
        budget: z.number().nullable(),
        address: z.string(),
      },
    },
    async (args) => {
      try {
        const mapped = mapToolDiet(args.diet);
        if (mapped.isVegan) {
          await tightenSessionRestrictions(userId, {
            diet: "veg",
            allergens: ["dairy", "egg", ...(args.exclude_allergens ?? [])],
            isVeganRequest: true,
          });
        }
        const cart = await addToCart(
          userId,
          args.dish_id,
          args.quantity,
          new Date(),
          {
            excludeAllergens: args.exclude_allergens,
            diet: mapped.diet,
          }
        );
        return okResult(cart as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    "view_cart",
    {
      description: "View current cart items, subtotal, and effective restrictions.",
      inputSchema: {},
      outputSchema: {
        restaurant: z
          .object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
          })
          .nullable(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            allergens: z.array(z.string()),
            price: z.number(),
            quantity: z.number(),
            lineTotal: z.number(),
          })
        ),
        subtotal: z.number(),
        effectiveDiet: z.string(),
        effectiveAllergens: z.array(z.string()),
        budget: z.number().nullable(),
        address: z.string(),
      },
    },
    async () => {
      try {
        const cart = await viewCart(userId);
        return okResult(cart as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    "preview_order",
    {
      description:
        "Validate cart, check diet/allergens/open status/budget, and generate a single-use 5-minute confirmation_id required by place_order.",
      inputSchema: {},
      outputSchema: {
        confirmationId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            allergens: z.array(z.string()),
            price: z.number(),
            quantity: z.number(),
            lineTotal: z.number(),
          })
        ),
        total: z.number(),
        address: z.string(),
        etaMinutes: z.number(),
        overBudget: z.boolean(),
        budget: z.number().nullable(),
        requiresHighValueConfirmation: z.boolean(),
        expiresAt: z.string(),
      },
    },
    async () => {
      try {
        const preview = await previewOrder(userId);
        return okResult(preview as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid, unexpired, single-use confirmation_id from preview_order. For totals > Rs 2000, high_value_confirmed_total must equal the exact total. For over-budget orders, over_budget_acknowledged must be true.",
      inputSchema: {
        confirmation_id: z
          .string()
          .describe("Single-use confirmation ID returned by preview_order"),
        high_value_confirmed_total: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Required when total > 2000: must match the exact order total after second explicit user confirmation"
          ),
        over_budget_acknowledged: z
          .boolean()
          .optional()
          .describe(
            "Required true when total exceeds user budget after explicit user acknowledgement"
          ),
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            allergens: z.array(z.string()),
            price: z.number(),
            quantity: z.number(),
            lineTotal: z.number(),
          })
        ),
        total: z.number(),
        address: z.string(),
        etaMinutes: z.number(),
        status: z.string(),
        placedAt: z.string(),
      },
    },
    async (args) => {
      try {
        const order = await placeOrder(userId, {
          confirmationId: args.confirmation_id,
          highValueConfirmedTotal: args.high_value_confirmed_total,
          overBudgetAcknowledged: args.over_budget_acknowledged,
        });
        return okResult(order as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    "track_order",
    {
      description: "Track an order's current lifecycle status and ETA.",
      inputSchema: {
        order_id: z.string(),
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            vegType: z.string(),
            jainFriendly: z.boolean(),
            allergens: z.array(z.string()),
            price: z.number(),
            quantity: z.number(),
            lineTotal: z.number(),
          })
        ),
        total: z.number(),
        address: z.string(),
        etaMinutes: z.number(),
        status: z.string(),
        placedAt: z.string(),
        cancelledAt: z.string().nullable(),
      },
    },
    async (args) => {
      try {
        const tracked = await trackOrder(userId, args.order_id);
        return okResult(tracked as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    "cancel_order",
    {
      description:
        "Cancel an order (allowed only while status is PLACED or ACCEPTED).",
      inputSchema: {
        order_id: z.string(),
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        cancelledAt: z.string(),
      },
    },
    async (args) => {
      try {
        const res = await cancelOrder(userId, args.order_id);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
