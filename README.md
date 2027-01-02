# Daylight — Personal Life Planner

A calm, responsive space to plan your days, notice your habits, and keep a record of what matters. Daylight starts with a blank planner and works without an account; add your own data as you go. Optional Supabase authentication adds cloud sync.

## What is included

- Daily dashboard with date navigation, water, sleep, screen-time tracking, habits, streaks, daily reading, and a one-line journal.
- End-of-day nutrition totals with editable daily targets, date-based history, and optional non-tracked cheat days.
- A dedicated Bookshelf for cover links, page progress, and date-keyed reading logs.
- Run and workout logs, pace calculations, and running trends.
- Draggable mind-map ideas, editable life-wheel scores and dated snapshots, and book library.
- Year heatmap, progress summaries, and searchable-by-date journal timeline.
- Live color/theme controls, local JSON export/import, responsive mobile navigation, and installable PWA manifest.
- PostgreSQL schema in `supabase/schema.sql`, with per-user RLS policies and date-indexed records.

## Stack and structure

- React 18, Vite, TypeScript (strict mode), Tailwind CSS, lucide-react, Recharts.
- Supabase Auth + PostgreSQL are optional. Without configuration, data is stored in this browser's local storage.

```text
src/
  App.tsx                 Main page views, interactions, and settings
  components/
    BookshelfPage.tsx     Book library, cover previews, and dated reading logs
  main.tsx                React entry point
  styles.css              Responsive glassmorphism design system
  types.ts                Shared strict TypeScript model
  services/
    defaults.ts           Blank planner defaults and date helpers
    supabase.ts           Optional cloud persistence
public/
  manifest.json           PWA metadata
supabase/
  schema.sql              Tables, indexes, triggers, and RLS policies
```

## Local development

Requirements: Node.js 20+ and npm.

1. Install packages:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env`. Leave Supabase values blank to use local mode.

3. Start the Vite development server:

   ```sh
   npm run dev
   ```

4. Create a production build:

   ```sh
   npm run build
   npm run preview
   ```

The planner starts blank: no habits, logs, books, mind-map ideas, or historical entries are preloaded. Theme and editable numeric targets have sensible defaults. Changes are saved automatically to local storage. Use **Me → Settings & appearance → Back up & restore** to export or import a JSON backup, or **Clear all data** to reset the planner after confirmation.

## Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it. This creates the user-owned data tables and turns on RLS for each.
3. In **Authentication → Providers**, enable Email. Configure email confirmation as desired.
4. Copy the project URL and publishable/anon key from **Project Settings → API** into `.env`:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

5. Restart Vite after changing environment variables. Sign in or create an account from **Me → Settings & appearance**. Each account's planner state is stored in its own `planner_state` row, and every daily snapshot is also upserted into `daily_records` by `(user_id, record_date)` so edits remain tied to their day.

Never place a Supabase service-role key in a `VITE_*` variable or browser code. Browser apps must use only the Supabase anon/publishable key with RLS enabled.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | No | Supabase project URL; leave blank for local mode |
| `VITE_SUPABASE_ANON_KEY` | No | Supabase public anon/publishable key; RLS is required |
No third-party secret belongs in frontend environment variables.

## Deploy to Vercel or Netlify

1. Push this project to your Git provider.
2. Import it into Vercel or Netlify. Both detect Vite automatically.
3. Set the build command to `npm run build` and output directory to `dist`.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables if using cloud sync.
5. Add the deployed origin to Supabase Auth's allowed redirect URLs.
6. Redeploy after updating environment variables.

The app is a client-side SPA; configure a fallback/rewrite from unknown paths to `/index.html` if you add routing later.

## PWA and mobile

The app includes `public/manifest.json`, a mobile viewport, and a fixed safe-area-aware bottom navigation. Serve the built app over HTTPS (or localhost during development) to make browser installation available. In Chrome/Android use **Install app** / **Add to Home screen**; in Safari/iOS use **Share → Add to Home Screen**.

## Customization, historical data, and backups

- Theme surface/accent colors, blur, corner radius, font, and targets update live and persist with planner data.
- The default UI starts with an empty planner in local mode. Each selected date has an independent `DayRecord`; editing another date does not reset or replace previous dates.
- Planner state is saved automatically. Download a JSON backup before switching browsers or clearing site data; import a previously exported JSON file to restore.
- With Supabase enabled, auth-scoped `planner_state` syncs across signed-in devices. Date-keyed nutrition, cheat-day, screen-time, and reading-log snapshots are upserted to the indexed `daily_records` archive. The schema also supplies normalized tables for habit logs, runs, workouts, books, and review snapshots.

## Notes

- No sample or demo entries are generated. Empty sections offer controls to add your first items.
- Email confirmation and password-reset email delivery are controlled by your Supabase project settings.
- Local planner data is not encrypted at rest beyond the browser's own storage protections. Use a device you control and export backups securely.
