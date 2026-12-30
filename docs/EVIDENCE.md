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

**Run:** `npm test` (178 tests) and `npm run test:db` (15 tests) on 2026-12-30, with simulated replies.

A timeout, prose instead of JSON, an unknown department, a skipped product, a cut-off answer, a used-up quota and a broken connection all leave every product in the list. When only some products are answered, those are sorted and the rest are shown as a failure. Two open windows together made two tries, not two each, and both showed the failure. Prose was also tried in the browser: the product stayed under Unsorted, with a message and a retry.

## D2 and D5: two devices

**Run:** two browser windows on one computer, local Supabase, 2026-12-30. The time is from the click in one window to the change on screen in the other. The limit for D2 is 2 seconds.

| Action | Time |
|---|---|
| Check a product | 28 ms |
| Move a product | 24 ms |
| Delete a product | 42 ms |
| Add a product | 34 ms |
| Change the order of departments (D5) | 19 ms |

The changed order was still there after a refresh (D5). `npm run test:db` also checks that a change is announced to other phones, only for the right list. With the live service stopped, a product deleted elsewhere still disappeared after 3 seconds, because the page then looks for itself every 15 seconds.

**What this does not show:** everything ran on one computer, with no real network in between. Both are repeated on two phones after the first deploy.

## Not checked yet

D2 and D5 on two real phones, D6 on the public site, and D7.
