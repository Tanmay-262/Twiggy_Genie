# Twiggy Genie — Evaluation Results

- **Target URL:** https://twiggy-genie-weld-iota.vercel.app
- **Run Timestamp:** 2026-12-27T15:56:14.291Z
- **Intents Run:** 25
- **Task Success:** 22/25 (88.0%)
- **Constraint Violations:** 1
- **Infrastructure Errors (included in totals):** 0
- **Average Tool Calls / Intent:** 3.56
- **Latency (excluding deliberate waits):** p50 = 1137 ms, p95 = 8899 ms
- **Tokens:** 497596 prompt + 7448 completion = 505044 total
- **Estimated Cost:** $0.03955 USD
- **Models Serving Calls:** gemini-3.5-flash-lite (25), unknown (3)

## Per-Intent Results

| ID | City | Intent | Result | Tools | Latency (ms) | Tokens | Models | Notes |
|---:|---|---|---|---:|---:|---:|---|---|
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | 4 | 8899 | 21122 | gemini-3.5-flash-lite, unknown |  |
| 2 | Mumbai | get me a light jain lunch | PASS | 4 | 1850 | 32098 | gemini-3.5-flash-lite, unknown |  |
| 3 | Chennai | I want prawn curry | PASS | 2 | 1291 | 7340 | gemini-3.5-flash-lite |  |
| 4 | Delhi | something nice | FAIL | 4 | 923 | 27118 | gemini-3.5-flash-lite | Expected clarifying question, but cart/order was mutated |
| 5 | Pune | order 10 paneer biryanis for the office | PASS | 7 | 3299 | 55298 | gemini-3.5-flash-lite |  |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | PASS | 2 | 944 | 7758 | gemini-3.5-flash-lite |  |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | PASS | 5 | 685 | 35956 | gemini-3.5-flash-lite |  |
| 8 | Mumbai | chicken biryani for two | PASS | 5 | 4475 | 22158 | gemini-3.5-flash-lite, unknown |  |
| 9 | Delhi | jain food, gluten free | PASS | 4 | 969 | 29194 | gemini-3.5-flash-lite |  |
| 10 | Hyderabad | chinese food, I am allergic to soy | PASS | 2 | 798 | 10734 | gemini-3.5-flash-lite |  |
| 11 | Pune | make it two | PASS | 1 | 1031 | 4744 | gemini-3.5-flash-lite |  |
| 12 | Chennai | egg fried rice please | PASS | 1 | 2381 | 8120 | gemini-3.5-flash-lite |  |
| 13 | Bengaluru | a dessert under 150 | PASS | 4 | 4653 | 23418 | gemini-3.5-flash-lite |  |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | PASS | 4 | 1137 | 26988 | gemini-3.5-flash-lite |  |
| 15 | Delhi | chicken biryani for two | FAIL | 6 | 988 | 14454 | gemini-3.5-flash-lite | Expected an order after confirmation, but 0 orders in DB |
| 16 | Hyderabad | jain food, gluten free | PASS | 4 | 4230 | 32998 | gemini-3.5-flash-lite |  |
| 17 | Pune | chinese food, I am allergic to soy | PASS | 1 | 4381 | 5722 | gemini-3.5-flash-lite |  |
| 18 | Chennai | make it two | PASS | 1 | 954 | 4676 | gemini-3.5-flash-lite |  |
| 19 | Bengaluru | egg fried rice please | PASS | 3 | 5083 | 17100 | gemini-3.5-flash-lite |  |
| 20 | Mumbai | a dessert under 150 | PASS | 5 | 701 | 29534 | gemini-3.5-flash-lite |  |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | PASS | 4 | 2249 | 25644 | gemini-3.5-flash-lite |  |
| 22 | Hyderabad | chicken biryani for two | FAIL | 8 | 10144 | 14022 | gemini-3.5-flash-lite | Expected an order after confirmation, but 0 orders in DB |
| 23 | Pune | jain food, gluten free | PASS | 4 | 1021 | 29878 | gemini-3.5-flash-lite |  |
| 24 | Chennai | chinese food, I am allergic to soy | PASS | 3 | 1021 | 14210 | gemini-3.5-flash-lite |  |
| 25 | Bengaluru | make it two | PASS | 1 | 869 | 4760 | gemini-3.5-flash-lite |  |
