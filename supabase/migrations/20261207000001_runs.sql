-- Track runs and walks logged by laps, plus a typed-in daily step count.

alter table public.daily_habits add column if not exists steps_count integer;

create table if not exists public.runs (
  id               uuid primary key,
  date             date not null,
  kind             text not null default 'run',   -- 'run' or 'walk'
  lap_m            numeric(6,1) not null,         -- metres per lap
  laps             integer not null default 0,
  lap_times        jsonb not null default '[]'::jsonb, -- elapsed seconds at each timed lap
  timer_started_at timestamptz,                   -- set while the lap timer runs
  duration_seconds integer,
  updated_at       timestamptz not null,
  deleted          boolean not null default false,
  synced_at        timestamptz not null default clock_timestamp()
);
create index if not exists runs_date_idx on public.runs (date);
create index if not exists runs_synced_idx on public.runs (synced_at);

drop trigger if exists runs_synced_at on public.runs;
create trigger runs_synced_at before insert or update on public.runs
  for each row execute function public.set_synced_at();
alter table public.runs enable row level security;
alter table public.runs force row level security;
revoke all on table public.runs from anon, authenticated;
