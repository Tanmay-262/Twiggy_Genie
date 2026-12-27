# Twiggy Genie — Architecture

## System Overview

```mermaid
flowchart LR
  User["User Browser / External MCP Client"] -->|Session Cookie| UI["Next.js App (/, /login, /profile)"]
  User -->|Bearer Token| MCP["/mcp (Stateless Streamable HTTP)"]
  UI -->|POST /api/chat| Chat["Genie Agent (/api/chat)"]
  Chat -->|Short-lived HMAC token| MCP
  Chat -->|Streaming + Tool Loop| LLM["Gemini (3.8-flash -> 3.5-flash-lite fallback)"]
  Chat -->|Clear 'yes' + pending preview| MCP
  MCP --> Guard["lib/guardrails (Diet, Allergens, Sanitization, Confirmation)"]
  MCP --> Comm["lib/commerce (Search, Menus, Cart, Orders)"]
  Comm -->|neon-serverless Pool + Drizzle| DB["Neon Postgres (ap-southeast-1)"]
  UI -->|SSE /api/orders/:id/events| Comm
```

## Data Model ([src/db/schema.ts](file:///c:/Users/Admin/Desktop/Twiggy_Genie/src/db/schema.ts))

- **`users`**: Profile (`email`, `passwordHash` via `scrypt`, `name`, `address`, `city`, `diet`, `allergens`, `budget`) and `mcpTokenHash` (SHA-256).
- **`restaurants`** (`R001`–`R120`) & **`dishes`** (`D0001`–`D3000`): Seeded idempotently from `data/restaurants.json` and `data/dishes.json`.
- **`carts`** & **`cart_items`**: One cart per user, single-restaurant constraint, plus `session_diet`, `session_allergens`, and `vegan_notice` (only tightenable).
- **`order_previews`**: Random UUID confirmation ID bound to `user_id`, `restaurant_id`, `items_snapshot`, `total`, `address`, `over_budget`, `requires_high_value_confirmation`, `preview_shown_to_user`, `high_value_first_confirmed`, 5-minute `expires_at`, and `consumed_at`.
- **`orders`**: Immutable order snapshot with `placed_at`, `eta_minutes`, and `cancelled_at`. Order status (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`, or `CANCELLED`) is computed deterministically from `placed_at` on a fixed timeline (`<1m`, `<3m`, `<10m`, `<20m`, `>=20m`).

## Why `confirmation_id` Lives in Server Code

1. **Single-use atomic consumption**: `placeOrder` runs inside a `neon-serverless` `Pool` WebSocket transaction and atomically consumes the preview (`UPDATE order_previews SET consumed_at = NOW() WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL AND expires_at > NOW()`). Concurrent `place_order` calls racing on one `confirmation_id` can create at most one order.
2. **Cart-change & expiry binding**: Any `add_to_cart`, quantity change, or session restriction tightening invalidates active previews; `place_order` also re-verifies that current cart items, total, address, open status, and safety rules still match the snapshot.
3. **LLM isolation**: Genie's LLM only sees 7 `/mcp` tools (`place_order` is excluded). App code in `/api/chat` executes `place_order` via `/mcp` (using a short-lived HMAC-signed `tg_chat_*` token) only when `preview_shown_to_user` is true and the user's latest message is a clear `"yes"` (`isClearYes`). Orders above ₹2,000 require two explicit confirmations tracked via `high_value_first_confirmed`.

## Guardrail Layers ([lib/guardrails/](file:///c:/Users/Admin/Desktop/Twiggy_Genie/lib/guardrails/))

- **Diet & Allergen Enforcement**: Runs in `add_to_cart`, `preview_order`, and `place_order` (as well as filtering `search_restaurants` and `get_menu`). Normalizes synonyms (`peanuts`/`groundnut` → `peanut`, `cashew`/`almond`/`tree_nuts` → `tree_nut`, `milk`/`paneer`/`ghee` → `dairy`, etc.), expands `"nuts"` to both `peanut` and `tree_nut`, maps `"vegan"` to `veg` + `dairy` + `egg` with a data caveat, rejects `veg_type === "egg"` for `egg` allergy, and rejects missing safety metadata for restricted users.
- **Untrusted Data & Prompt Injection Defense**: `restaurant.description` is stripped from all LLM/MCP responses; restaurant and dish names are sanitized (`sanitizeName`).

## How Genie Decides Ask vs. Act

- In [lib/agent/prompt.ts](file:///c:/Users/Admin/Desktop/Twiggy_Genie/lib/agent/prompt.ts), Genie is instructed to ask **one** short clarifying question without calling `add_to_cart` or `preview_order` when a request is underspecified (e.g., `"something nice"`, or `"make it two"` on an empty cart).
- When enough constraints are present (e.g., `"chicken biryani for two"`, `"light jain lunch"`), Genie acts immediately via `search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`, states its assumption (restaurant chosen), and asks for `"yes"`.

## Eval Failure Analysis & Fix (Intent #4)

- **Intent #4 (Delhi)**: `"something nice"` (`expect: { asks_clarifying_question: true }`).
- **Before**: Failed (`tools=4`) — `gemini-3.5-flash-lite` eagerly searched, picked a dish, added it to cart, and created a preview instead of asking a clarifying question.
- **Fix**: Updated [lib/agent/prompt.ts](file:///c:/Users/Admin/Desktop/Twiggy_Genie/lib/agent/prompt.ts) with an explicit `CLARIFYING QUESTION VS ACTING` rule forbidding `add_to_cart` / `preview_order` on vague requests with no dish, cuisine, meal type, or budget.
- **After**: Passed (`tools=0`) — Genie asked one clarifying question without mutating the cart or database.

## Key Architectural Trade-offs

- **Order status computed from timestamps:** Computing `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` deterministically from `placed_at` works cleanly on stateless serverless functions without background workers or cron jobs; trade-off is simulated progression rather than real kitchen/rider webhooks.
- **Estimated ETA from city centroid:** User profiles store `city` and text `address` without coordinates, so Haversine distance from the city centroid (`20 km/h` + 5 min pickup) + `prep_minutes` avoids external geocoding latency/keys; trade-off is approximate travel time.
- **In-memory rate limiting on `/api/eval/token`:** Avoids an external Redis dependency and keeps latency near zero; trade-off is per-instance state that resets across cold serverless instances.
- **Stateless `/mcp` (`sessionIdGenerator: undefined`):** Eliminates cross-request memory and works across any serverless instance without sticky sessions; trade-off is instantiating a lightweight `McpServer` + transport per request.
- **Model fallback (`gemini-3.8-flash` → `gemini-3.5-flash-lite`):** Automatically handles `503`/`429`/timeout errors on free-tier quotas instead of failing user requests; trade-off is slight latency and reasoning variance when falling back.
