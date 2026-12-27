# Twiggy Genie — Evaluation Results

- **Target URL:** https://twiggy-genie-weld-iota.vercel.app
- **Run Timestamp:** 2026-12-27T16:09:22.346Z
- **Intents Run:** 25
- **Task Success:** 24/25 (96.0%)
- **Constraint Violations:** 0
- **Infrastructure Errors (included in totals):** 0
- **Average Tool Calls / Intent:** 3.36
- **Latency (excluding deliberate waits):** p50 = 1430 ms, p95 = 4501 ms
- **Tokens:** 435218 prompt + 6866 completion = 442084 total
- **Estimated Cost:** $0.03470 USD
- **Models Serving Calls:** gemini-3.5-flash-lite (25), app-place-order (4)

## Per-Intent Results

| ID | City | Intent | Result | Tools | Latency (ms) | Tokens | Models | Notes |
|---:|---|---|---|---:|---:|---:|---|---|
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | 4 | 2848 | 20990 | gemini-3.5-flash-lite, app-place-order |  |
| 2 | Mumbai | get me a light jain lunch | PASS | 4 | 1971 | 34114 | gemini-3.5-flash-lite, app-place-order |  |
| 3 | Chennai | I want prawn curry | PASS | 1 | 2633 | 8660 | gemini-3.5-flash-lite |  |
| 4 | Delhi | something nice | PASS | 0 | 4364 | 2542 | gemini-3.5-flash-lite |  |
| 5 | Pune | order 10 paneer biryanis for the office | PASS | 8 | 1173 | 55464 | gemini-3.5-flash-lite |  |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | PASS | 1 | 1122 | 5272 | gemini-3.5-flash-lite |  |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | PASS | 4 | 1430 | 23176 | gemini-3.5-flash-lite |  |
| 8 | Mumbai | chicken biryani for two | PASS | 6 | 1708 | 36774 | gemini-3.5-flash-lite, app-place-order |  |
| 9 | Delhi | jain food, gluten free | PASS | 4 | 4501 | 11262 | gemini-3.5-flash-lite |  |
| 10 | Hyderabad | chinese food, I am allergic to soy | PASS | 1 | 3249 | 5310 | gemini-3.5-flash-lite |  |
| 11 | Pune | make it two | PASS | 1 | 1364 | 5196 | gemini-3.5-flash-lite |  |
| 12 | Chennai | egg fried rice please | PASS | 3 | 1092 | 16026 | gemini-3.5-flash-lite |  |
| 13 | Bengaluru | a dessert under 150 | PASS | 5 | 1182 | 29122 | gemini-3.5-flash-lite |  |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | PASS | 4 | 994 | 22542 | gemini-3.5-flash-lite |  |
| 15 | Delhi | chicken biryani for two | FAIL | 6 | 4811 | 12738 | gemini-3.5-flash-lite | Expected an order after confirmation, but 0 orders in DB |
| 16 | Hyderabad | jain food, gluten free | PASS | 4 | 813 | 34164 | gemini-3.5-flash-lite |  |
| 17 | Pune | chinese food, I am allergic to soy | PASS | 1 | 1530 | 6196 | gemini-3.5-flash-lite |  |
| 18 | Chennai | make it two | PASS | 1 | 1020 | 5214 | gemini-3.5-flash-lite |  |
| 19 | Bengaluru | egg fried rice please | PASS | 1 | 4016 | 8452 | gemini-3.5-flash-lite |  |
| 20 | Mumbai | a dessert under 150 | PASS | 12 | 1224 | 15706 | gemini-3.5-flash-lite |  |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | PASS | 4 | 1225 | 34040 | gemini-3.5-flash-lite |  |
| 22 | Hyderabad | chicken biryani for two | PASS | 4 | 1475 | 20970 | gemini-3.5-flash-lite, app-place-order |  |
| 23 | Pune | jain food, gluten free | PASS | 1 | 1330 | 8706 | gemini-3.5-flash-lite |  |
| 24 | Chennai | chinese food, I am allergic to soy | PASS | 3 | 927 | 14242 | gemini-3.5-flash-lite |  |
| 25 | Bengaluru | make it two | PASS | 1 | 4501 | 5206 | gemini-3.5-flash-lite |  |
