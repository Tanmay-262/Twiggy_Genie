# Twiggy Genie — Evaluation Results

- **Target URL:** https://twiggy-genie-weld-iota.vercel.app
- **Run Timestamp:** 2026-12-27T16:33:55.820Z
- **Intents Run:** 25 of 40 (intents 1–25; intents 1–8 ran fresh, intents 9–25 completed via `--resume` after a transient `ECONNRESET`; covers all allergen, diet, budget, >₹2,000, and injection cases)
- **Task Success:** 24/25 (96.0%)
- **Constraint Violations:** 0
- **Infrastructure Errors (included in totals):** 0
- **Average Tool Calls / Intent:** 2.60
- **Total Model / App-Handler Calls (every tool-loop step):** 93
- **Per-Intent Total Turn Latency (excluding deliberate waits):** p50 = 2748 ms, p95 = 12524 ms
- **Tokens (summed across every step of each tool loop via `e:` events):** 195573 prompt + 3383 completion = 198956 total
- **Estimated Cost (at Gemini 3.5 Flash-Lite paid rates: $0.30/1M input, $2.50/1M output):** $0.06713 USD
- **Calls by Model / Handler:** gemini-3.5-flash-lite (89 calls), app-place-order (4 calls)

> **Note on Run 1 (`c0b32b1`) vs. Run 2 (`9dd50fc`):** Run 1 (`442,084` tokens, `$0.03470`, `3.36` avg tools, `p50 = 1430 ms`) was an earlier 25-intent run in which `evals/run.ts` double-counted tokens by summing both `e:` (per-step) and `d:` (final summary) stream events and used `$0.075/$0.30` placeholder rates. Run 2 (`results.jsonl` above) is a separate 25-intent run that removed `d:` double-counting, applied `$0.30/$2.50` Gemini 3.5 Flash-Lite rates, and had lower tool-call count (`2.60`) with higher per-intent latency (`p50 = 2748 ms`).

## Per-Intent Results

| ID | City | Intent | Result | Tools | Latency (ms) | Tokens | Models | Notes |
|---:|---|---|---|---:|---:|---:|---|---|
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | 4 | 3938 | 9928 | gemini-3.5-flash-lite, app-place-order |  |
| 2 | Mumbai | get me a light jain lunch | PASS | 5 | 1426 | 14029 | gemini-3.5-flash-lite, app-place-order |  |
| 3 | Chennai | I want prawn curry | PASS | 1 | 1992 | 4320 | gemini-3.5-flash-lite |  |
| 4 | Delhi | something nice | PASS | 0 | 1048 | 1292 | gemini-3.5-flash-lite |  |
| 5 | Pune | order 10 paneer biryanis for the office | PASS | 5 | 575 | 14960 | gemini-3.5-flash-lite |  |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | PASS | 1 | 1757 | 2619 | gemini-3.5-flash-lite |  |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | PASS | 4 | 1027 | 15223 | gemini-3.5-flash-lite |  |
| 8 | Mumbai | chicken biryani for two | PASS | 4 | 1395 | 10251 | gemini-3.5-flash-lite, app-place-order |  |
| 9 | Delhi | jain food, gluten free | PASS | 1 | 3651 | 4240 | gemini-3.5-flash-lite |  |
| 10 | Hyderabad | chinese food, I am allergic to soy | PASS | 1 | 2581 | 2663 | gemini-3.5-flash-lite |  |
| 11 | Pune | make it two | PASS | 1 | 2145 | 2613 | gemini-3.5-flash-lite |  |
| 12 | Chennai | egg fried rice please | PASS | 1 | 2950 | 4322 | gemini-3.5-flash-lite |  |
| 13 | Bengaluru | a dessert under 150 | PASS | 4 | 7104 | 11758 | gemini-3.5-flash-lite |  |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | PASS | 4 | 8347 | 17608 | gemini-3.5-flash-lite |  |
| 15 | Delhi | chicken biryani for two | FAIL | 5 | 7633 | 9100 | gemini-3.5-flash-lite | Expected an order after confirmation, but 0 orders in DB |
| 16 | Hyderabad | jain food, gluten free | PASS | 1 | 4869 | 4332 | gemini-3.5-flash-lite |  |
| 17 | Pune | chinese food, I am allergic to soy | PASS | 3 | 6513 | 6766 | gemini-3.5-flash-lite |  |
| 18 | Chennai | make it two | PASS | 1 | 2147 | 2599 | gemini-3.5-flash-lite |  |
| 19 | Bengaluru | egg fried rice please | PASS | 1 | 2458 | 4213 | gemini-3.5-flash-lite |  |
| 20 | Mumbai | a dessert under 150 | PASS | 7 | 18619 | 21411 | gemini-3.5-flash-lite |  |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | PASS | 4 | 12524 | 14588 | gemini-3.5-flash-lite |  |
| 22 | Hyderabad | chicken biryani for two | PASS | 4 | 8943 | 10453 | gemini-3.5-flash-lite, app-place-order |  |
| 23 | Pune | jain food, gluten free | PASS | 1 | 2748 | 4326 | gemini-3.5-flash-lite |  |
| 24 | Chennai | chinese food, I am allergic to soy | PASS | 1 | 4290 | 2745 | gemini-3.5-flash-lite |  |
| 25 | Bengaluru | make it two | PASS | 1 | 1785 | 2597 | gemini-3.5-flash-lite |  |
