-- Daylight Personal Life Planner
-- Run this file in the Supabase SQL editor. All user-owned tables enforce RLS.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- A date-keyed archive stores the complete daily snapshot independently for every day.
create table if not exists public.daily_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  water_glasses integer not null default 0 check (water_glasses >= 0),
  sleep_hours numeric(4,2) not null default 0 check (sleep_hours >= 0),
  mood smallint check (mood between 1 and 5),
  journal text not null default '',
  completed_tasks jsonb not null default '[]'::jsonb,
  habit_completions jsonb not null default '[]'::jsonb,
  meals jsonb not null default '[]'::jsonb,
  daily_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, record_date)
);
create index if not exists daily_records_user_date_idx on public.daily_records (user_id, record_date desc);

create table if not exists public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  title text not null,
  start_time time not null,
  period text not null default 'Morning',
  color text not null default '#a78bfa',
  completed boolean not null default false,
  source text not null default 'local' check (source in ('local', 'google')),
  google_event_id text,
  google_calendar_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists schedule_items_user_date_idx on public.schedule_items (user_id, record_date, start_time);
create unique index if not exists schedule_items_google_event_idx
  on public.schedule_items (user_id, google_calendar_id, google_event_id)
  where google_event_id is not null;

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  title text not null,
  completed boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists todos_user_date_idx on public.todos (user_id, record_date, sort_order);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  icon text not null default '✦',
  color text not null default '#a78bfa',
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists habits_user_active_idx on public.habits (user_id, sort_order) where archived_at is null;

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  record_date date not null,
  completed boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, habit_id, record_date)
);
create index if not exists habit_logs_user_date_idx on public.habit_logs (user_id, record_date desc);

create table if not exists public.streaks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  current_days integer not null default 0 check (current_days >= 0),
  best_days integer not null default 0 check (best_days >= current_days),
  slipped_at date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  meal_type text not null check (meal_type in ('Breakfast', 'Lunch', 'Dinner', 'Snack')),
  name text not null,
  calories numeric(8,2) not null default 0,
  protein_g numeric(8,2) not null default 0,
  carbs_g numeric(8,2) not null default 0,
  fat_g numeric(8,2) not null default 0,
  added_sugar_g numeric(8,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meals_user_date_idx on public.meals (user_id, record_date desc);

create table if not exists public.food_staples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  meal_type text not null default 'Snack',
  calories numeric(8,2) not null default 0,
  protein_g numeric(8,2) not null default 0,
  carbs_g numeric(8,2) not null default 0,
  fat_g numeric(8,2) not null default 0,
  added_sugar_g numeric(8,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  expires_on date,
  used boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_date date not null,
  distance_km numeric(8,2) not null check (distance_km > 0),
  duration_minutes numeric(8,2) not null check (duration_minutes > 0),
  run_type text not null default 'Easy',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists runs_user_date_idx on public.runs (user_id, run_date desc);

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_date date not null,
  name text not null,
  exercises jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workouts_user_date_idx on public.workouts (user_id, workout_date desc);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  author text not null default '',
  page_count integer not null default 0 check (page_count >= 0),
  current_page integer not null default 0 check (current_page >= 0),
  status text not null default 'To Read' check (status in ('To Read', 'Reading', 'Finished')),
  rating smallint check (rating between 1 and 5),
  notes text not null default '',
  quotes jsonb not null default '[]'::jsonb,
  started_on date,
  finished_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists books_user_status_idx on public.books (user_id, status);

create table if not exists public.life_wheel_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  score smallint not null default 5 check (score between 1 and 10),
  color text not null default '#a78bfa',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.life_wheel_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  scores jsonb not null default '{}'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists life_wheel_snapshots_user_date_idx on public.life_wheel_snapshots (user_id, snapshot_date desc);

create table if not exists public.mind_map_nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.mind_map_nodes(id) on delete cascade,
  label text not null,
  position_x numeric(7,4) not null default 0.5,
  position_y numeric(7,4) not null default 0.5,
  color text not null default '#a78bfa',
  map_key text not null default '2027',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mind_map_nodes_user_key_idx on public.mind_map_nodes (user_id, map_key);

create table if not exists public.user_targets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_calories integer not null default 2100,
  daily_protein_g integer not null default 120,
  daily_carbs_g integer not null default 230,
  daily_fat_g integer not null default 70,
  daily_added_sugar_g integer not null default 35,
  daily_water_glasses integer not null default 8,
  daily_sleep_hours numeric(4,2) not null default 8,
  yearly_books integer not null default 24,
  yearly_running_km integer not null default 500,
  weekly_running_km integer not null default 20,
  weekly_workouts integer not null default 3,
  countdown_title text not null default 'A year of becoming',
  countdown_date date not null default '2027-01-01',
  updated_at timestamptz not null default now()
);

create table if not exists public.theme_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  theme jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists theme_presets_user_name_idx on public.theme_presets (user_id, name);

create table if not exists public.google_calendar_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  visible_calendar_ids text[] not null default '{}'::text[],
  selection_configured boolean not null default false,
  last_synced_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Enable RLS and restrict every row to its authenticated owner.
do $$
declare
  table_name text;
  table_names text[] := array[
    'planner_state', 'daily_records', 'schedule_items', 'todos', 'habits',
    'habit_logs', 'streaks', 'meals', 'food_staples', 'pantry_items', 'runs', 'workouts',
    'books', 'life_wheel_categories', 'life_wheel_snapshots', 'mind_map_nodes',
    'user_targets', 'theme_presets', 'google_calendar_preferences'
  ];
begin
  foreach table_name in array table_names loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_owner_all', table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      table_name || '_owner_all',
      table_name
    );
  end loop;
end;
$$;

alter table public.profiles enable row level security;
drop policy if exists profiles_owner_all on public.profiles;
create policy profiles_owner_all on public.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.profiles, public.planner_state, public.daily_records, public.schedule_items,
  public.todos, public.habits, public.habit_logs, public.streaks, public.meals,
  public.food_staples, public.pantry_items, public.runs, public.workouts, public.books,
  public.life_wheel_categories, public.life_wheel_snapshots, public.mind_map_nodes,
  public.user_targets, public.theme_presets, public.google_calendar_preferences
to authenticated;

-- Automatically provision a profile for a new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', new.email));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Keep mutable record timestamps consistent.
do $$
declare
  table_name text;
  table_names text[] := array[
    'profiles', 'planner_state', 'daily_records', 'schedule_items', 'todos', 'habits',
    'streaks', 'meals', 'food_staples', 'pantry_items', 'runs', 'workouts', 'books',
    'life_wheel_categories', 'mind_map_nodes', 'user_targets', 'theme_presets',
    'google_calendar_preferences'
  ];
begin
  foreach table_name in array table_names loop
    execute format('drop trigger if exists %I on public.%I', table_name || '_set_updated_at', table_name);
    execute format(
      'create trigger %I before update on public.%I for each row execute procedure public.set_updated_at()',
      table_name || '_set_updated_at',
      table_name
    );
  end loop;
end;
$$;
