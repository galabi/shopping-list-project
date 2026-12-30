# Build plan

**Status:** approved by the project owner on 2026-12-29 · Built from [SPEC.md](SPEC.md)

One agent, one branch per step, in order. The owner reads and merges each step before the next begins.

## Technical choices

| Part | Choice | Why |
|---|---|---|
| Site | React, TypeScript, Vite | Common and well documented; types catch a class of mistakes early |
| Server | Netlify Functions | Keeps the Gemini and Supabase secret keys away from the browser |
| Database | Supabase Postgres | Lists survive a refresh and are shared between phones |
| Live updates | Supabase Broadcast | Works without sign-up |
| Dragging | dnd-kit | Handles touch and keyboard, which are easy to get wrong by hand |
| Response validation | Zod | Checks the shape of Gemini's answer before it is trusted |
| Tests | Vitest, and two real browser windows for sharing | Fast logic tests. Playwright was planned but not needed: announcing is tested against the real local service |

## How it fits together

- **Only the server touches the database.** Row level security is on with no policies, so the browser's public key reads nothing.
- **Live updates carry no data.** After a change the server broadcasts "changed" on the list's channel, and each open phone fetches the list again. A forged message can only cause an extra fetch. Phones also fetch on reconnect and when returning to the tab.
- **Adding and classifying are separate requests.** The product is saved and shown first, so a Gemini failure cannot lose it.
- **A late Gemini answer cannot override a person.** The server writes a department only if the product is still waiting for one.
- **The order comes from code.** Gemini returns a product id and a department from a fixed list. Unknown departments and skipped products become "Unsorted".

### Data

- `lists`: random id (128 bits or more), department order, created time
- `items`: id, list, name, department, who set it (nobody, Gemini or a person), checked, created time
- `gemini_calls`: time, model, number of products, tokens, duration, outcome. Used for the daily cap and as the audit trail; no product names

### Limits [Approved]

200 products per list, 100 characters per name, 50 products per Gemini call, 10-second timeout with one retry, and a daily call cap set below the quota shown in AI Studio.

### Local first, accounts last [Decided]

Until step 4 is done, Supabase runs on the developer's computer in Docker, through the Supabase CLI. It is the same database and live-update service as the hosted one, so moving later means changing addresses and keys, not code. The hosted Supabase and Netlify accounts are opened between steps 4 and 5.

The cost: problems that only appear on the real hosting are found late. The first deploy therefore has to happen before the shopping trip, by Jan 13.

## Steps

### 1. Foundation (Jan 1–3)
Project setup, type check, linter, tests, and a GitHub check that blocks merging when one fails.
**Done when:** a deliberately failing test blocks a merge.
**Needs the owner:** GitHub account, approval to publish the repo, branch protection.

### 2. A list that works, without AI (Jan 4–7)
Create a list, open it by link, add, paste, check, undo, delete and move between departments. New products go to "Unsorted". Empty, invalid-link and no-connection states. Built in two merges: the screen first, then the server and the database in Docker.
**Done when:** a list made in one browser opens in another after a refresh, and tests cover every action.
**Needs the owner:** Docker Desktop running.

### 3. Classification (Jan 8–10)
Gemini on the server, validation, sorting and failed states, retry, caps.
**Done when:** mocked error, timeout, prose, unknown department and skipped product all leave the list intact (D4), then the real run passes D1 and D3. The key is absent from the built site (D6).
**Needs the owner:** Gemini key, the quota shown in AI Studio, the lecturer's answer about the terms.

### 4. Live sharing and order (Jan 11–13)
Broadcast, share button, dragging departments, order saved per list.
**Done when:** D2 and D5 pass with two browsers. They are repeated on two real phones after the first deploy.

### First deploy (by Jan 13)
Move to hosted Supabase and Netlify.
**Done when:** a list made on one phone opens on another, and D6 passes on the public site.
**Needs the owner:** Supabase and Netlify accounts, keys placed in Netlify by the owner.

### 5. Real use (Jan 14–15)
One shopping trip (D7), notes, fixes.

### 6. Submission (Jan 16–18)
README, final check of D1–D7 with evidence, no new features.

## Every merge needs

1. Tests, type check and linter pass.
2. The change was reviewed against the specification in a fresh session.
3. The owner read the change and tried it.
4. The pull request says what was run and what was not checked.

## Risks

| Risk | Response |
|---|---|
| The Gemini quota is too small, or its terms do not fit | Find out before step 3. The model call sits behind one function, so another provider can replace it |
| Fewer than 18 of 20 correct | Improve the instructions, never the test list. Record every attempt |
| Netlify credits run out | Test locally, deploy only at the end of a step |
| Supabase pauses the project | Open the site weekly until the grade arrives |
| Falling behind | Drop D3 and pasting first, as the specification says |

## Not yet verified

- Whether the Supabase setting that allows public channels is on by default.
- The Gemini quota for this account.
