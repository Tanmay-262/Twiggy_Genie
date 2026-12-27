# Twiggy Genie

AI-powered food ordering backend, stateless Streamable HTTP MCP server (`/mcp`), and streaming Genie web agent built with Next.js (App Router, TypeScript), Neon Postgres + Drizzle ORM, `@modelcontextprotocol/sdk`, and Vercel AI SDK.

- **Live Production URL:** https://twiggy-genie-weld-iota.vercel.app
- **GitHub Repository:** https://github.com/Tanmay-262/Twiggy_Genie

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables** in `.env.local` (do not commit secrets):
   - `DATABASE_URL` — Neon Postgres connection string (production)
   - `TEST_DATABASE_URL` — Separate Neon branch connection string for `npm test`
   - `GEMINI_API_KEY` — Google AI Studio API key
   - `AUTH_SECRET` — Secret for signing `httpOnly` session cookies and short-lived `/api/chat` → `/mcp` tokens
   - `LLM_PROVIDER` — `google`
   - `LLM_MODEL` — `gemini-3.8-flash`
   - `LLM_FALLBACK_MODEL` — `gemini-3.5-flash-lite`
3. **Push schema & seed dataset (120 restaurants, 3,000 dishes):**
   ```bash
   npm run db:push
   npm run db:seed
   ```
4. **Run locally:**
   ```bash
   npm run dev
   ```

## Obtaining a Test Bearer Token (`POST /api/eval/token`)

**Bash / curl:**
```bash
curl -s -X POST https://twiggy-genie-weld-iota.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":1000}'
```

**PowerShell:**
```powershell
$resp = Invoke-RestMethod -Method Post `
  -Uri "https://twiggy-genie-weld-iota.vercel.app/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":1000}'
$resp.token
```

## MCP Endpoint & Inspector Verification

- **Endpoint:** `https://twiggy-genie-weld-iota.vercel.app/mcp` (Stateless Streamable HTTP, `Authorization: Bearer <token>`)
- **Tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Verify with MCP Inspector:**
  1. Generate a token via `POST /api/eval/token` (above) or via `/profile` in the web app.
  2. Run `npx @modelcontextprotocol/inspector`.
  3. Select **Streamable HTTP**, enter `https://twiggy-genie-weld-iota.vercel.app/mcp`, and set Bearer Token to your token.
  4. Click **Connect** → **List Tools** and test `search_restaurants` → `get_menu` → `add_to_cart` → `preview_order` → `place_order` → `track_order` → `cancel_order`.

## Evaluation Results

Full per-intent results are in [evals/RESULTS.md](file:///c:/Users/Admin/Desktop/Twiggy_Genie/evals/RESULTS.md) (judged from Postgres database state, never from model wording; run via `npm run eval`).

- **Intents Run:** 25 of 40 (intents 1–25; intents 1–8 fresh, intents 9–25 via `--resume` after `ECONNRESET`; covering all allergen, diet, budget, >₹2,000, and injection cases)
- **Task Success:** 24/25 (96.0%)
- **Constraint Violations:** 0
- **Infrastructure Errors:** 0
- **Average Tool Calls / Intent:** 2.60
- **Total Model / App-Handler Calls (every tool-loop step):** 93 (`gemini-3.5-flash-lite`: 89, `app-place-order`: 4)
- **Per-Intent Total Turn Latency (excluding deliberate waits):** `p50 = 2748 ms`, `p95 = 12524 ms`
- **Tokens & Estimated Cost (summed across every tool-loop step):** 198,956 total tokens (`$0.06713 USD` at Gemini 3.5 Flash-Lite paid rates: `$0.30/1M` input, `$2.50/1M` output)
- **Test DB Note:** `npm test` (17/17 passing) ran against the production `DATABASE_URL` (with test-user cleanup) because `TEST_DATABASE_URL` was not configured.

## Known Limits

- **LLM Quota & Model Fallback:** On Google AI Studio free tier, `gemini-3.8-flash` (20 req/day) falls back automatically to `gemini-3.5-flash-lite` (15 req/min) on `503`/`429`/timeout; if both are exhausted, `/api/chat` returns a friendly busy message rather than HTTP 500.
- **Estimated ETA:** User profiles store `city` and text `address` without coordinates, so travel time is estimated via Haversine distance from the city centroid (`20 km/h` + 5 min pickup) + dish `prep_minutes`.
- **In-Memory Rate Limit:** `POST /api/eval/token` uses an in-memory per-instance sliding window (120 req/min/IP), which resets across cold serverless instances.
- **Free-Text & Vegan Dataset Caveats:** `data/dishes.json` does not have an explicit `vegan` boolean; `"vegan"` tightens to `veg` excluding `dairy` and `egg` and surfaces a data caveat.
