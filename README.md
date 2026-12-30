# Shared shopping list, sorted by department

A phone website for people who shop from a list someone sent them. Paste the list, Gemini sorts every product into a supermarket department, and you walk the store once, in order. Share the link and everyone sees changes as they happen. No sign-up.

<img src="docs/design/screen.jpg" alt="The list on a phone: products grouped under Fruit and Vegetables, Bread and Bakery, and Dairy and Eggs, with a ring showing 5 left to pick up" width="300">

**Status:** every planned feature is built and tested on a local computer. The site is not online yet; see [the deploy guide](docs/DEPLOY.md).

## Why

A real shopping trip went wrong: the list came over WhatsApp in random order, so we kept returning to the same aisle and missed products. The problem was the order, so order is what this project puts first.

## What it does

- Add a product, or paste a whole list with one product per line
- Sort products into 11 departments with Gemini, and correct any of them by hand
- Check off, undo and delete products
- Drag departments into the order of your store
- Share by link, with changes on other phones right away
- Keep changes on screen and send them again when the signal is weak

What it deliberately does not do, such as prices and real aisle numbers, is in [the specification](docs/SPEC.md#4-out-of-scope-decided).

## How it works

```mermaid
flowchart LR
  A[Phone] -->|changes| B[Server: Netlify Functions]
  B --> C[(Database: Supabase)]
  B -->|product names| D[Gemini]
  B -.->|"changed", no data| E[Supabase Broadcast]
  E -.-> F[Other phones]
  F -->|fetch the list| B
```

- **Keys stay on the server.** The browser never talks to Gemini or to the database tables.
- **A product is saved first and sorted after.** If Gemini fails, the product stays on the list under Unsorted.
- **Gemini's answer is checked.** Only a department from the closed list is accepted, and a person's choice always wins.
- **The link is the key to the list.** It holds 128 random bits. Anyone who has it can edit the list.

Built with React, TypeScript, Vite, Netlify Functions, Supabase and Gemini.

## Run it on your computer

You need Node.js 24 and Docker.

```bash
npm ci
git config core.hooksPath .githooks
npm run db:start
cp .env.example .env
npx supabase status -o env
```

The last command prints the local addresses and keys. Copy them into `.env`:

| In `.env` | From the printed values |
|---|---|
| `SUPABASE_URL` and `VITE_SUPABASE_URL` | `API_URL` |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` |
| `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` |
| `GEMINI_API_KEY` | Your own key from [Google AI Studio](https://aistudio.google.com/apikey). Without it everything works except sorting |

Then start the site:

```bash
npm run dev
```

## Checks

| Command | What it checks |
|---|---|
| `npm run check` | Types, lint, tests and build. GitHub runs the same four and blocks a merge when one fails |
| `npm run test:db` | Tables, permissions and live updates, against the local Supabase |
| `npm run test:gemini` | 20 products against the real Gemini. Uses three calls from the daily quota |

Results for each criterion, and what they do not prove, are in [the evidence](docs/EVIDENCE.md).

## How it was built

The code was written by an AI agent, Claude Code, directed by one person. The record is in this repo:

1. **Think first.** The agent interviewed the owner before any code. The questions, answers and approved assumptions are in [the specification](docs/SPEC.md#appendix-a-interview-questions-and-answers).
2. **Fix the test before the result.** The [20 test products](docs/TEST-PRODUCTS.md) and their answers were approved before Gemini ever saw them.
3. **Choose the design.** The first mockup was rejected as too plain. The [first](docs/design/options.html) and [second](docs/design/options-2.html) round of options are kept.
4. **Build in steps.** One branch per step in [the plan](docs/PLAN.md), merged only by the owner.
5. **No gate, no merge.** Main accepts only changes that pass all checks. [A pull request with a deliberately broken test](https://github.com/galabi/shopping-list-project/pull/2) was opened to try it, and closed without merging.
6. **Fresh eyes.** Each feature step was reviewed in a new session that had not written the code. All the tests were green each time, and the reviews still found real problems: 4 in the screen, 13 in saving, 13 in sorting and 8 in live updates. All were fixed.

The agent's standing rules are in [CLAUDE.md](CLAUDE.md).
