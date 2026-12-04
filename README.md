# Showup

A personal, single-user workout tracker. It's an installable PWA built with Next.js, IndexedDB and Supabase. Built for the gym floor: one-handed, offline-first, no login screen.

- **Today**: today's session, make-up prompts ("Never miss twice"), week strip, consistency ring, habits.
- **Logger**: prefilled sets, +/- steppers, progression hints, auto rest timer, stopwatch for timed holds, wake lock.
- **History**: calendar plus an editable list of past workouts.
- **Progress**: strength charts (top set / est. 1RM), body weight with 7-day average and trend, first pull-up tracker, weekly consistency.
- **Program**: read-only view of `src/data/program.ts`.

## How it works

```
Phone (PWA) ── IndexedDB (local copy, every write lands here first)
     │            └─ outbox queue ──► POST /api/sync ──► Supabase Postgres (service role)
     └─ service worker: caches the app shell and build assets, never /api
```

- **Access**: one secret, `APP_ACCESS_KEY`. A proxy (`src/proxy.ts`, Next 16's replacement for middleware) gates every page and API route. The browser gets an httpOnly, Secure, SameSite=Lax cookie that holds an HMAC of the key (never the key itself), valid for 400 days and refreshed on each visit. Rotating the key logs every device out.
- **Data**: all database access happens in route handlers with the service role key. Every table has RLS enabled and no policies, so the public anon key can't read anything.
- **Sync**: last-write-wins per row (`updated_at`), with tombstones for deletes. Sync runs after writes, on reconnect, on focus and every minute. The dot in the header shows its state.

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in the three values
npm run dev                  # http://localhost:3000
npm test                     # unit tests (vitest)
npm run build                # production build
```

Open `http://localhost:3000/?key=YOUR_KEY` once, or enter the key on the unlock page.

`.env.example`:

```
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
APP_ACCESS_KEY=
```

## Supabase setup

1. Create a project at supabase.com.
2. Run the migrations in order. Choose one way:
   - **SQL editor** (simplest): open *SQL Editor → New query*, paste the whole of `supabase/migrations/20261204000001_init.sql` and run it. Then do the same with `supabase/migrations/20261204000002_storage.sql`.
   - **Supabase CLI**: `npx supabase login`, then `npx supabase link --project-ref <your-ref>`, then `npx supabase db push`.
3. Copy the keys from *Project Settings → API*:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `service_role` key (or a new-style **secret** key, `sb_secret_…`) → `SUPABASE_SERVICE_ROLE_KEY`

   You don't need the anon/publishable key. The app never uses it.
4. Optional: import exercise images with `npm run import-images -- --dry-run` (prints the match report), then `npm run import-images`.

   The images come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), released under The Unlicense (public domain). Images you uploaded yourself are kept unless you pass `--force`.

## Generate the access key

```bash
openssl rand -base64 48
```

No openssl (Windows PowerShell)?

```powershell
[Convert]::ToBase64String((1..48 | % { Get-Random -Max 256 }) -as [byte[]])
```

Use at least 32 characters. Keys shorter than 16 are rejected.

## Deploy to Vercel

1. Push this repo to GitHub and import it in Vercel (framework: Next.js; the defaults are fine).
2. In *Settings → Environment Variables*, add these for **Production** (and Preview if you use it):

   | Name | Value | Notes |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | public, used for image URLs |
   | `SUPABASE_SERVICE_ROLE_KEY` | service role / secret key | mark **Sensitive** |
   | `APP_ACCESS_KEY` | your generated key | mark **Sensitive** |

3. Deploy. After changing an env var, redeploy so it takes effect.
4. On your phone, open the one-time URL **in Safari (iPhone) or Chrome (Android)**:
   `https://<your-domain>/?key=<APP_ACCESS_KEY>`

   Then *Share → Add to Home Screen*. **On iPhone, the installed app doesn't share cookies with Safari.** Open the home-screen app once and enter the key in its unlock field. It then stays unlocked (the 400-day cookie refreshes on every use).

> The `?key=` URL ends up in browser history and in Vercel's request logs. Typing the key into the unlock field avoids that. If the key ever leaks, set a new `APP_ACCESS_KEY` and redeploy: every device is logged out.

## Custom domain

Vercel → Project → *Settings → Domains → Add* → enter e.g. `gym.example.com`. At your DNS provider add the record Vercel shows (usually `CNAME gym → cname.vercel-dns.com`, or an `A` record for an apex domain). HTTPS is issued automatically. Then use `https://gym.example.com/?key=…` once. Cookies are per domain, so unlock again on the new domain.

## Editing the program

Everything about the plan lives in **`src/data/program.ts`**: sessions, exercises, sets, rep ranges, rest times, notes, form cues, alternatives, supersets, week-based set changes (`setsByWeek`), per-exercise increments (`increment`), and harder variations. Edit it, commit, and redeploy.

- Keep each exercise's `id` stable once you've logged sets for it: history and progression are keyed by it. Renaming `name` is safe.
- `repMin`/`repMax` are seconds when `timed: true`, and `null` for "2 reps short of failure" sets.
- `mediaPath` is an object path inside the `exercise-media` bucket. Images uploaded in the app or imported by the script override it.

## Progression rule

`src/lib/progression.ts` (pure, unit tested):

- **Weighted**: if every working set last time reached the top of the rep range, suggest the smallest increment. The increment comes from the exercise override, then Settings, then the default (2.5 kg for dumbbells and cables, 5 kg for machines). Otherwise, hold the weight and add reps.
- **Bodyweight and timed**: add reps or seconds first. Once all sets are at the top of the range, show the harder variation.
- **Deload**: in week 7 and every 7th week after, a banner shows and the default set count drops to about two thirds.

## Notes and limits

- Rate limiting of wrong keys is in memory (5 failures per 15 min per IP, per server instance). It's a speed bump: the real protection is a long random key.
- Units are kg only.
- Reset (Settings) deletes workouts, metrics, habits and settings on all devices through sync. Exercise images are kept. Export first.
- Vibration isn't supported on iPhone, so the rest timer beeps instead. Keep the phone off silent.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Vitest unit tests (progression, schedule, program week, access key, sync queue, stats) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run icons` | regenerate PWA icons |
| `npm run import-images` | import exercise images from free-exercise-db |
