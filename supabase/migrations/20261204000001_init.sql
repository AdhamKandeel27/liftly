-- Liftly: single-user workout tracker schema.
-- No user_id columns: there is exactly one user. Access is only through the
-- app's server routes using the service role key. RLS is enabled with NO
-- policies, so the anon and authenticated roles can never read or write.

-- synced_at is set by the server on every write and is the pull cursor.
-- updated_at is set by the client that made the change and drives
-- last-write-wins per row.
create or replace function public.set_synced_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

create table if not exists public.user_settings (
  id          text primary key,
  start_date  date,
  body_weight numeric(6,2) not null default 105,
  height_cm   numeric(5,1) not null default 178,
  units       text not null default 'kg',
  theme       text not null default 'dark',
  increments  jsonb not null default '{}'::jsonb,
  milestones  jsonb not null default '{}'::jsonb, -- first pull-up checklist
  updated_at  timestamptz not null,
  deleted     boolean not null default false,
  synced_at   timestamptz not null default clock_timestamp()
);

create table if not exists public.workout_sessions (
  id               uuid primary key,
  session_key      text not null check (session_key in ('s1','s2','s3','s4')),
  date             date not null,
  started_at       timestamptz not null,
  finished_at      timestamptz,
  duration_seconds integer,
  warmup           jsonb not null default '[]'::jsonb,
  skipped          jsonb not null default '[]'::jsonb,
  swaps            jsonb not null default '{}'::jsonb,
  incline_walk     boolean not null default false,
  notes            text,
  updated_at       timestamptz not null,
  deleted          boolean not null default false,
  synced_at        timestamptz not null default clock_timestamp()
);
create index if not exists workout_sessions_date_idx on public.workout_sessions (date);
create index if not exists workout_sessions_synced_idx on public.workout_sessions (synced_at);

-- No foreign key to workout_sessions on purpose: offline sync may deliver rows
-- in any order, and a set must never be rejected because its parent is late.
create table if not exists public.set_logs (
  id          uuid primary key,
  session_id  uuid not null,
  exercise_id text not null,
  variant     text,
  set_index   integer not null,
  weight      numeric(6,2),
  reps        integer,
  seconds     integer,
  done        boolean not null default false,
  date        date not null,
  updated_at  timestamptz not null,
  deleted     boolean not null default false,
  synced_at   timestamptz not null default clock_timestamp()
);
create index if not exists set_logs_session_idx on public.set_logs (session_id);
create index if not exists set_logs_exercise_idx on public.set_logs (exercise_id, date);
create index if not exists set_logs_synced_idx on public.set_logs (synced_at);

create table if not exists public.body_metrics (
  id          text primary key, -- the date, one entry per day
  date        date not null,
  weight      numeric(6,2),
  waist       numeric(6,2),
  updated_at  timestamptz not null,
  deleted     boolean not null default false,
  synced_at   timestamptz not null default clock_timestamp()
);
create index if not exists body_metrics_synced_idx on public.body_metrics (synced_at);

create table if not exists public.daily_habits (
  id               text primary key, -- the date
  date             date not null,
  protein          boolean not null default false,
  steps            boolean not null default false,
  sleep            boolean not null default false,
  activity_done    boolean not null default false,
  activity_minutes integer,
  updated_at       timestamptz not null,
  deleted          boolean not null default false,
  synced_at        timestamptz not null default clock_timestamp()
);
create index if not exists daily_habits_synced_idx on public.daily_habits (synced_at);

create table if not exists public.exercise_media (
  id          text primary key, -- exercise id from src/data/program.ts
  path        text not null,    -- object path in the exercise-media bucket
  updated_at  timestamptz not null,
  deleted     boolean not null default false,
  synced_at   timestamptz not null default clock_timestamp()
);
create index if not exists exercise_media_synced_idx on public.exercise_media (synced_at);
create index if not exists user_settings_synced_idx on public.user_settings (synced_at);

do $$
declare t text;
begin
  foreach t in array array['user_settings','workout_sessions','set_logs','body_metrics','daily_habits','exercise_media']
  loop
    execute format('drop trigger if exists %I_synced_at on public.%I', t, t);
    execute format('create trigger %I_synced_at before insert or update on public.%I for each row execute function public.set_synced_at()', t, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke execute on function public.set_synced_at() from anon, authenticated, public;
