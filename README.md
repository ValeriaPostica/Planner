# Daylight — Personal Life Planner

A calm, responsive space to plan your days, notice your habits, and keep a record of what matters. Daylight starts with a blank planner and works without an account; add your own data as you go. Optional Supabase authentication adds cloud sync.

## What is included

- Daily dashboard with date navigation, time-blocked plans, to-dos, water, sleep history, nutrition totals, habits, streaks, reading progress, and a one-line journal.
- Nutrition logging by meal, quick-add staples, pantry checklist, and editable daily targets.
- Run and workout logs, pace calculations, and running trends.
- Weekly time-block grid with Google Calendar event import and event creation/deletion.
- Draggable mind-map ideas, editable life-wheel scores and dated snapshots, and book library.
- Year heatmap, progress summaries, and searchable-by-date journal timeline.
- Live color/theme controls, local JSON export/import, responsive mobile navigation, and installable PWA manifest.
- PostgreSQL schema in `supabase/schema.sql`, with per-user RLS policies and date-indexed records.

## Stack and structure

- React 18, Vite, TypeScript (strict mode), Tailwind CSS, lucide-react, Recharts.
- Supabase Auth + PostgreSQL are optional. Without configuration, data is stored in this browser's local storage.
- Google Calendar OAuth is initiated through Supabase's Google provider. The app uses the provider access token in the active auth session; it does not store OAuth tokens in planner tables.

```text
src/
  App.tsx                 Main page views, interactions, and settings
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

The planner starts blank: no habits, tasks, meals, logs, books, mind-map ideas, calendar events, or historical entries are preloaded. Theme and editable numeric targets have sensible defaults. Changes are saved automatically to local storage. Use **Me → Settings & appearance → Back up & restore** to export or import a JSON backup, or **Clear all data** to reset the planner after confirmation.

## Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it. This creates the user-owned data tables and turns on RLS for each.
3. In **Authentication → Providers**, enable Email. Configure email confirmation as desired.
4. For Google sign-in and calendar access, configure the Google provider as described below.
5. Copy the project URL and publishable/anon key from **Project Settings → API** into `.env`:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   VITE_APP_URL=http://localhost:5173
   ```

6. Restart Vite after changing environment variables. Sign in or create an account from **Me → Settings & appearance**. Each account's planner state is stored in its own `planner_state` row, and every daily snapshot is also upserted into `daily_records` by `(user_id, record_date)` so edits remain tied to their day.

Never place a Supabase service-role key or Google client secret in a `VITE_*` variable or browser code. Browser apps must use only the Supabase anon/publishable key with RLS enabled.

## Google Calendar configuration

1. In Google Cloud Console, create/select a project and enable **Google Calendar API**.
2. Configure the OAuth consent screen and add the test users if the app remains in testing mode.
3. Create an OAuth client ID for a Web application. Add the Supabase callback URL shown on the Google provider settings page (typically `https://YOUR_PROJECT.supabase.co/auth/v1/callback`) as an authorized redirect URI.
4. In Supabase **Authentication → Providers → Google**, add the Google client ID and client secret. Add your local and deployed app origins to Supabase's allowed redirect URLs (for example `http://localhost:5173/` and `https://your-domain.example/`).
5. In **Me → Settings & appearance → Cloud & calendar**, connect Google and use **Sync calendars now**. After sync, select which calendars appear in the week grid. Imported items are tagged as Google events.

Google access is requested with `https://www.googleapis.com/auth/calendar`. The app uses the active Supabase session's provider token for direct Calendar API requests. OAuth availability and token lifetime depend on the Supabase/Google provider configuration; reconnect if Google returns an authorization error. The browser-only implementation does not keep a server-side refresh token.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | No | Supabase project URL; leave blank for local mode |
| `VITE_SUPABASE_ANON_KEY` | No | Supabase public anon/publishable key; RLS is required |
| `VITE_APP_URL` | No | Canonical app URL for provider/deployment configuration |

No third-party secret belongs in frontend environment variables. Google OAuth secrets are configured in the Supabase dashboard.

## Deploy to Vercel or Netlify

1. Push this project to your Git provider.
2. Import it into Vercel or Netlify. Both detect Vite automatically.
3. Set the build command to `npm run build` and output directory to `dist`.
4. Add the same `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_APP_URL` build environment variables if using cloud sync.
5. Add the deployed origin to Supabase Auth's allowed redirect URLs and the Google OAuth consent/client configuration.
6. Redeploy after updating environment variables.

The app is a client-side SPA; configure a fallback/rewrite from unknown paths to `/index.html` if you add routing later.

## PWA and mobile

The app includes `public/manifest.json`, a mobile viewport, and a fixed safe-area-aware bottom navigation. Serve the built app over HTTPS (or localhost during development) to make browser installation available. In Chrome/Android use **Install app** / **Add to Home screen**; in Safari/iOS use **Share → Add to Home Screen**.

## Customization, historical data, and backups

- Theme surface/accent colors, blur, corner radius, font, and targets update live and persist with planner data.
- The default UI starts with an empty planner in local mode. Each selected date has an independent `DayRecord`; editing another date does not reset or replace previous dates.
- Planner state is saved automatically. Download a JSON backup before switching browsers or clearing site data; import a previously exported JSON file to restore.
- With Supabase enabled, auth-scoped `planner_state` syncs across signed-in devices. Daily snapshots are upserted to the indexed `daily_records` archive; the schema additionally supplies normalized tables for schedule items, todos, habit logs, meals, runs, workouts, and review snapshots.
- Google Calendar events remain in Google Calendar; the planner stores event identifiers and display data only.

## Notes

- No sample or demo entries are generated. Empty sections offer controls to add your first items.
- Email confirmation, password-reset email delivery, OAuth consent, and calendar authorization are controlled by your Supabase/Google project settings.
- Local planner data is not encrypted at rest beyond the browser's own storage protections. Use a device you control and export backups securely.
