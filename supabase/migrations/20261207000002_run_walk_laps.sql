-- Runs can mix running and walking laps: count walking laps separately
-- (runs.laps holds the running laps) and record which kind each timed lap was.
-- Both are nullable: rows saved before this change have neither.

alter table public.runs add column if not exists walk_laps integer;
alter table public.runs add column if not exists lap_kinds jsonb; -- 'run' | 'walk' per entry of lap_times
