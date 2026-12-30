# Evidence for the definition of done

What was run for each criterion in [SPEC.md](SPEC.md), section 5, and what came out.

## D1 and D3: sorting quality and speed

**Run:** `npm run test:gemini` on 2026-12-30, real Gemini, model `gemini-3.6-flash`, the 20 products in [TEST-PRODUCTS.md](TEST-PRODUCTS.md) in one call.

| Run | Correct (at least 18) | Time (under 5 s) | Tokens in + out |
|---|---|---|---|
| 1 | 20 of 20 | 1.86 s | 368 + 225 |
| 2 | 20 of 20 | 2.80 s | 368 + 513 |
| 3 | 20 of 20 | 1.85 s | 368 + 225 |

An earlier set of three calls the same day also passed both limits, but its exact scores were not printed.

**What this does not show**

- The prompt says that frozen and canned products follow their form, and that toilet paper belongs to Cleaning & Household. These rules define our departments, but they also settle several of the 20 products, so the score is likely higher than for an unseen list.
- All 20 names are in English. Other languages were not measured.
- The time is for the Gemini call alone, from a laptop. The hosted site is not measured yet.

The real shopping trip (D7) is the fairer test.

## D4: Gemini fails

**Run:** `npm test` (143 tests) and `npm run test:db` (11 tests) on 2026-12-30, with simulated replies.

A timeout, prose instead of JSON, an unknown department, a skipped product, a cut-off answer, a used-up quota and a broken connection all leave every product in the list. When only some products are answered, those are sorted and the rest are shown as a failure. Prose was also tried in the browser: the product stayed under Unsorted, with a message and a retry.

## Not checked yet

D2, D5, D6 on the public site, and D7.
