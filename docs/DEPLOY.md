# Putting the site online

**Status:** written on 2026-12-30 from the official documentation. Not carried out yet. Correct it while following it.

The owner does the sign-ins and copies the keys. Keys go from one dashboard straight into the other, never through a chat or a file in this repo.

## Before starting

- [ ] The lecturer confirmed that Gemini's free tier fits this project ([SPEC, section 10](SPEC.md#10-free-service-limits-checked-on-2026-12-29))
- [ ] The daily quota for `gemini-3.6-flash` is known, from [AI Studio](https://aistudio.google.com/rate-limit)
- [ ] `main` is green on GitHub

## 1. Database: Supabase

1. In the [Supabase dashboard](https://supabase.com/dashboard) create a project on the free plan, in a European region. Save the database password in a password manager.
2. Copy the project ref from the dashboard address: `supabase.com/dashboard/project/<project-ref>`.
3. In the project folder, sign in and connect. The second command may ask for the database password.

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link --project-ref <project-ref>
   ```

4. See which tables would be created, then create them:

   ```bash
   npx supabase db push --remote --dry-run
   ```

   ```bash
   npx supabase db push --remote
   ```

   Never change tables in the dashboard. The next push would fail.
5. In the Realtime settings, check that **Allow public access to channels** is on. It is the default. Live updates carry no products, so this exposes nothing.

## 2. Site and server: Netlify

1. In [Netlify](https://app.netlify.com/start) import the GitHub repo. Build command, folder and Node version come from `netlify.toml` and `.nvmrc`.
2. **Before the first deploy** add these variables. Later they are under Project configuration, Environment variables.

   | Name | Value | Mark as "Contains secret values" |
   |---|---|---|
   | `SUPABASE_URL` | Project URL, from the Connect window in Supabase | No |
   | `SUPABASE_SECRET_KEY` | Secret key, from Settings, API Keys | **Yes** |
   | `GEMINI_API_KEY` | Key from AI Studio | **Yes** |
   | `GEMINI_DAILY_CALLS` | A number below the daily quota | No |
   | `VITE_SUPABASE_URL` | The same Project URL | No |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key, from Settings, API Keys | No |

   The two `VITE_` values are public and end up in the site. Netlify fails a build that contains a value marked secret, so do not mark them, nor `SUPABASE_URL`.
3. Deploy.
4. Save credits: a production deploy costs 15 of the 300 free ones, and every merge to `main` starts one. Between releases, set Build status to **Stopped builds** under Project configuration, Developer settings, Continuous deployment. After switching it back on, the next push starts a deploy.

## 3. Check the live site

Replace `SITE` with the address Netlify gave.

- [ ] A list made on one phone opens on another from the shared link
- [ ] **D2:** five changes appear on the second phone within 2 seconds
- [ ] **D5:** departments can be dragged by touch, and the order appears on the second phone after a refresh
- [ ] **D3:** 20 pasted products are sorted within 5 seconds
- [ ] A wrong link such as `SITE/l/x` shows "List not found"
- [ ] The phone's own share menu opens
- [ ] **D6:** no secret in the files the browser gets. When all is well this prints only the names of the two script files:

  ```bash
  main=$(curl -s SITE | grep -oE 'index-[A-Za-z0-9_-]+\.js'); for f in $main $(curl -s "SITE/assets/$main" | grep -oE '[A-Za-z]+-[A-Za-z0-9_-]{8}\.js' | sort -u); do echo "$f"; curl -s "SITE/assets/$f" | grep -oE 'sb_secret|GEMINI_API_KEY|AIza[A-Za-z0-9_-]{10}|AQ\.[A-Za-z0-9_-]{10}'; done
  ```

Write the results in [EVIDENCE.md](EVIDENCE.md), put the address in the README, and correct this guide where it was wrong.

## Keeping it alive until the grade

- Supabase pauses a free project after a week without use. Open a list once a week.
- Check the credits left in Netlify after each deploy.

## If something goes wrong

| What you see | Look here |
|---|---|
| "Couldn't open the list" | Netlify function logs. Usually a missing variable or a paused Supabase project |
| "Couldn't sort" on every product | The same logs: a missing Gemini key, or the reason Google gave |
| "Automatic sorting is used up for today" | The limit in `GEMINI_DAILY_CALLS`, or Google's own quota |
| Changes arrive after 15 seconds and not at once | The two `VITE_` variables. They are read while building, so deploy again after changing them |
| The new version is broken | In Netlify, Deploys, publish the previous deploy again. No new build is needed |

A leaked key must be replaced, not only removed: create a new one in Supabase or AI Studio, update Netlify, then delete the old one.
