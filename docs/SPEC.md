# Specification: shared shopping list, sorted by department

**Status:** version 1, assumptions approved on 2026-12-29 · **Due:** 2027-01-18

Tags: **[Decided]** stated by the project owner · **[Approved]** proposed by the agent, approved by the owner

## 1. The problem

People shopping from a list sent over WhatsApp keep returning to the same aisle and miss products, because the order of the list has nothing to do with the order of the store. **[Decided]**

**Goal:** walk through the store once, in order, without missing products.
**Tie-breaker:** when two requirements conflict, list order wins over sharing and over any other addition.

## 2. Stakeholders

| Who | What matters to them |
|---|---|
| The shopper in the store (first user: the project owner) **[Approved]** | Seeing what is left to pick up in the current department |
| Someone sharing the list remotely | Adding a product and knowing it arrived |
| The developer, one person **[Decided]** | Finishing on time and understanding the code |
| The lecturer | Opening a public repo and verifying every claim |
| Service providers (Gemini, Supabase, Netlify) | Use within their quotas and terms |

## 3. Scope of the first version

1. Create a list and get a link to share, with no sign-up. **[Decided]**
2. Add a single product, or paste a whole list from WhatsApp, one product per line. **[Approved: pasting]**
3. Classify each product into a department from a closed list, using Gemini. **[Decided]**
4. Show the list by department, in a default order that can be changed by dragging and is saved for that list. **[Decided]**
5. Move a product to another department by hand. **[Approved]**
6. Check off a product, undo it, and delete a product. **[Approved]**
7. Changes appear immediately for everyone who has the link open. **[Decided]**

### Departments and default order [Approved]

1. Fruit & Vegetables
2. Bread & Bakery
3. Dairy & Eggs
4. Meat, Poultry & Fish
5. Pantry & Canned Goods
6. Snacks & Sweets
7. Drinks
8. Cleaning & Household
9. Personal Care & Hygiene
10. Baby
11. Frozen

"Unsorted" is always shown at the top of the list. It is not a department Gemini guesses.

## 4. Out of scope [Decided]

- Real aisle numbers per branch
- Prices and comparison between supermarkets
- User accounts and purchase history
- Barcode scanning and product photos
- Splitting products between shoppers
- Full offline use
- Saving a department order per branch

## 5. Definition of done

| # | Criterion | How it is checked |
|---|---|---|
| D1 | At least 18 of the 20 test products are classified correctly **[Decided]** | Against the [test list](TEST-PRODUCTS.md), whose answers were fixed before any run. Written by the agent, approved by the owner |
| D2 | A change appears on a second device within 2 seconds on a working connection **[Approved]** | Two devices, five actions |
| D3 | 20 products are classified within 5 seconds **[Approved]** | Three timed runs |
| D4 | When Gemini fails, no product disappears and the list keeps working | Simulated error, timeout and malformed response |
| D5 | A changed department order survives a refresh and appears for the other person | Two devices |
| D6 | The Gemini key appears neither in the browser nor in Git history | Traffic inspection and repo scan |
| D7 | One real shopping trip without returning to a department because a product was shown in the wrong place | A short written record of the trip |

## 6. Interface

- **Language:** the whole site is in English, left to right. **[Decided]** Product names are shown exactly as typed, in any language. D1 measures English names only.
- **Hierarchy:** what is left to pick up comes first, by department. Checked products move to the bottom of their department.
- **Interaction:** one add field at the top of the screen **[Decided]**, tap to check, drag departments, a share button, and a menu on each product to move or delete it. No other controls.
- **Finished departments** stay open, marked "Done". **[Decided]**
- **Look:** white, calm and spacious, option F in [the second round of designs](design/options-2.html). **[Decided]** Each department has a blue icon and no number, so it is not mistaken for a real aisle. Yellow is kept for what needs attention. A ring in the header fills up as products are checked. The title scrolls away and the add field stays in view.
- **How the look was chosen:** a [first mockup](design/main-screen.html) with hanging signs, then [four different directions](design/options.html), then three refinements of the signs' blue and yellow. The mockups show appearance; where they differ from this document, this document wins.
- **Fit:** comfortable to use on a phone with one hand. **[Approved]**

| State | What the user sees |
|---|---|
| Empty list | A short explanation and the add field |
| Classifying | The product appears at once, marked "Sorting" |
| Classification failed | The product under "Unsorted", with a message and a retry. One retry is automatic, shared by all open phones |
| Gemini is unsure | The product stays under "Unsorted" and is not asked about again |
| The daily limit is reached | A message that departments are chosen by hand until tomorrow |
| No connection | A clear message, and editing is locked so nobody believes a change was saved |
| A change is not saved yet | It stays on screen and is sent again until it is saved. A yellow message counts what is waiting, and closing the page asks first **[Decided]** |
| Checking for changes failed | The list stays, with a message that it may be out of date |
| The server refuses a product, for example because the list is full | The reason, and the product returns to the add field |
| The list cannot be opened | "Couldn't open the list". The page keeps trying |
| The list was deleted while open | Its products stay on screen and can be moved to a new list **[Approved]** |
| Live updates are down | The page looks for changes itself every 15 seconds |
| Invalid link | "List not found" and an option to create a new one |

## 7. Architectural boundaries

- A website for phones, not an app-store app. **[Approved]**
- Netlify for the site and server code, Supabase for the database and live updates. **[Approved]**
- The browser never calls Gemini directly. The key is kept on the server only.
- Gemini returns only a department from the closed list, or "Unsorted". Code decides the order.
- Products added together are sent in one call. A saved classification is not sent again.
- The number of calls and the input length are capped.
- A list is created with its first product, so visits alone leave no empty lists behind. **[Approved]**
- The list identifier is long and random. A list cannot be read from the database without its identifier.
- Two edits to the same product: the last one is kept. **[Approved]** A stuck change is dropped by the database after 4 seconds, before it is sent again, so it is not written over a newer one.

**Request path:** browser → server → save the product → Gemini → validate the answer → update the database → all open browsers.

## 8. Verification

- Tests are written from this specification, before the code or by an agent that has not seen it.
- Regular tests use mocked Gemini responses. The D1 check runs against the real Gemini, separately.
- The 20 products include spelling mistakes, brand names and ambiguous products.
- Nothing merges to main without passing tests, type check and linter, and a human reading the change.

## 9. Known pitfalls

- Gemini may return a department that does not exist, skip a product, or return prose instead of structured data.
- A wrong classification can look convincing, so correcting it by hand must be easy.
- A manual correction overrides Gemini, even if a late answer arrives after it.
- A product name is untrusted input and may contain instructions to the model. Treat it as data only.
- Anyone holding the link can edit. Do not write sensitive information in a list.

## 10. Free service limits (checked on 2026-12-29)

| Service | What was found | What we do |
|---|---|---|
| Gemini | `gemini-3.8-flash` and `gemini-3.6-flash` are available for free. Their quota is not published and is shown only in AI Studio | Check the quota in the account before the classification stage |
| Gemini | On the free tier, Google uses content to improve its products and human reviewers may read it | Send product names only. No notice on the site **[Decided]**, since a move to the paid tier is possible. Revisit if the site opens to the public on the free tier |
| Gemini | The terms require age 18 and bar apps aimed at minors. They also describe the use as professional or business, not consumer | **Open:** ask the lecturer |
| Gemini | The free tier may not be offered to users in the EEA, the UK or Switzerland. Israel is on the list of available regions | Do not distribute there |
| Supabase | 500 MB, 200 concurrent connections, 2 million messages per month | Sufficient |
| Supabase | A free project is paused after one week of inactivity | Check that the site is up at submission, and weekly until the grade arrives |
| Netlify | 300 credits, 15 per production deploy: at most 20 deploys, before traffic | Test locally and group changes before deploying |
| Netlify | A server function is limited to 60 seconds | Sufficient |

Not found: what Netlify does when the credits run out.

Sources: aistudio.google.com/docs (pricing, rate-limits, terms, available-regions), supabase.com/pricing, supabase.com/docs/guides/realtime/limits, netlify.com/pricing, docs.netlify.com/build/functions/configuration

## 11. Schedule [Approved]

| Dates | Output |
|---|---|
| Dec 29–31 | Specification approved, limits checked, test list written |
| Jan 1–3 | Public repo, `CLAUDE.md`, protected main, secret blocking, design |
| Jan 4–7 | List, adding, checking off, and a first deploy |
| Jan 8–10 | Classification with Gemini, failure states and the D1 check |
| Jan 11–13 | Sharing, live updates and dragging departments |
| Jan 14–15 | Real shopping trip and fixes |
| Jan 16–17 | Documentation and final check, no new features |
| Jan 18 | Submission |

If we fall behind, the first to go are D3 and pasting a whole list. Classification, failure states and tests are not dropped.

## Appendix A: interview questions and answers

The interview was held in Hebrew and is summarised here.

| Question | Answer |
|---|---|
| What is the problem? | A list on WhatsApp, and returning to the same aisle several times |
| Why did it happen? | Mainly order: the list was mixed up and products were missed |
| Who is the user, and in which supermarket? | Dynamic, for every case |
| Who is the first user? | Not answered. Chosen instead: any supermarket, sorted with Gemini |
| How will we know it worked? | 18 of 20 from a closed list, without expecting 100% |
| How is the list shared? | A link with no sign-up, changes appear immediately |
| What is out of scope? | All seven additions. A default order that can be changed |
| What are the constraints? | Due January 18, one person, Gemini free tier |

## Appendix B: assumptions approved on 2026-12-29

1. The first user is the project owner, with one other person sharing the list.
2. The departments and their order in section 3.
3. A whole list can be pasted from WhatsApp.
4. A department can be corrected, a check undone and a product deleted.
5. The targets: 2 seconds for updates and 5 seconds for classification.
6. A website for phones. Its language was first approved as Hebrew, then changed to English by the owner the same day.
7. Netlify and Supabase, also on their free tiers.
8. When two edits collide, the last one is kept.
9. The schedule in section 11.
