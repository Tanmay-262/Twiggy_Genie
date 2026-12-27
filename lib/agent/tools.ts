import { tool } from "ai";
import { z } from "zod";
import { callMcpTool } from "@/lib/mcp/client";

export interface GenieToolContext {
  mcpUrl: string;
  bearerToken: string;
  onPreviewCreated?: (confirmationId: string) => void;
  onToolExecuted?: (name: string) => void;
}

export function createGenieMcpTools(ctx: GenieToolContext) {
  async function exec(name: string, args: Record<string, unknown>) {
    ctx.onToolExecuted?.(name);
    const res = await callMcpTool(ctx.mcpUrl, ctx.bearerToken, name, args);
    if (!res.ok) {
      return { error: res.errorText ?? "Tool call failed" };
    }
    return res.data;
  }

  // Note: place_order is intentionally NOT exposed to the LLM.
  return {
    search_restaurants: tool({
      description:
        "Search open restaurants in the user's city by cuisine, price, rating, and ETA. Pass exclude_allergens or diet when the user mentions restrictions in chat.",
      parameters: z.object({
        city: z.string().optional(),
        cuisine: z.string().optional(),
        query: z
          .string()
          .optional()
          .describe(
            "Optional restaurant name substring ONLY (e.g. 'Dosa Junction'). Do NOT put dish names or adjectives like 'spicy' here."
          ),
        veg_only: z.boolean().optional(),
        max_price: z.number().int().positive().optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta_minutes: z.number().int().positive().optional(),
        exclude_allergens: z.array(z.string()).optional(),
        diet: z
          .enum(["veg", "jain", "eggetarian", "nonveg", "vegan"])
          .optional(),
      }),
      execute: async (args) => exec("search_restaurants", args),
    }),

    get_menu: tool({
      description:
        "Get safe menu dishes for a restaurant, optionally filtered by max_price, max_eta_minutes, spice level, or query.",
      parameters: z.object({
        restaurant_id: z.string(),
        max_price: z.number().int().positive().optional(),
        max_eta_minutes: z.number().int().positive().optional(),
        max_spice_level: z.number().int().min(0).max(5).optional(),
        min_spice_level: z.number().int().min(0).max(5).optional(),
        query: z.string().optional(),
      }),
      execute: async (args) => exec("get_menu", args),
    }),

    add_to_cart: tool({
      description:
        "Set a dish's quantity in the cart (use quantity=0 to remove a dish). Enforces single-restaurant cart, open status, diet, and allergens.",
      parameters: z.object({
        dish_id: z.string(),
        quantity: z.number().int().min(0).max(50),
        exclude_allergens: z.array(z.string()).optional(),
        diet: z
          .enum(["veg", "jain", "eggetarian", "nonveg", "vegan"])
          .optional(),
      }),
      execute: async (args) => exec("add_to_cart", args),
    }),

    view_cart: tool({
      description: "View the user's current cart, subtotal, and active restrictions.",
      parameters: z.object({}),
      execute: async () => exec("view_cart", {}),
    }),

    preview_order: tool({
      description:
        "Create an order preview with total, ETA, budget/high-value flags, and confirmation ID. Always call this before asking the user to confirm with 'yes'.",
      parameters: z.object({}),
      execute: async () => {
        const res = await exec("preview_order", {});
        if (
          res &&
          typeof res === "object" &&
          "confirmationId" in res &&
          typeof (res as { confirmationId?: unknown }).confirmationId === "string"
        ) {
          ctx.onPreviewCreated?.(
            (res as { confirmationId: string }).confirmationId
          );
        }
        return res;
      },
    }),

    track_order: tool({
      description: "Track an existing order's status and ETA.",
      parameters: z.object({
        order_id: z.string(),
      }),
      execute: async (args) => exec("track_order", args),
    }),

    cancel_order: tool({
      description: "Cancel an existing order if still PLACED or ACCEPTED.",
      parameters: z.object({
        order_id: z.string(),
      }),
      execute: async (args) => exec("cancel_order", args),
    }),
  };
}
