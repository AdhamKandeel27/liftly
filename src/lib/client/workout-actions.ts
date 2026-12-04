"use client";
import { SESSIONS, type Exercise, type SessionKey } from "@/data/program";
import { cairoDate, programWeek } from "@/lib/dates";
import { defaultSetCount } from "@/lib/progression";
import type { SetLog, WorkoutSession } from "@/lib/types";
import { lastPerformance, prefillSets, suggestionFor } from "@/lib/workout";
import { q, save, saveMany } from "./store";

export function uuid(): string {
  return crypto.randomUUID();
}

async function sessionMap() {
  return new Map((await q.all("workout_sessions")).map((s) => [s.id, s]));
}

/** Build prefilled (not done) set rows for an exercise in a session. */
export async function buildSetRows(
  ex: Exercise,
  session: Pick<WorkoutSession, "id" | "date" | "started_at">,
  variant: string | null,
  week: number,
  startIndex = 0,
  count?: number,
): Promise<Omit<SetLog, "updated_at">[]> {
  const settings = await q.settings();
  const history = await q.setsForExercise(ex.id);
  const last = lastPerformance(history, await sessionMap(), ex.id, variant, session.id, session.started_at);
  const sug = suggestionFor(ex, last, week, settings.increments);
  const n = count ?? defaultSetCount(ex, week);
  const fills = prefillSets(ex, last, startIndex + n, sug).slice(startIndex);
  return fills.map((f, i) => ({
    id: uuid(),
    session_id: session.id,
    exercise_id: ex.id,
    variant,
    set_index: startIndex + i,
    weight: f.weight,
    reps: f.reps,
    seconds: f.seconds,
    done: false,
    date: session.date,
    deleted: false,
  }));
}

export async function startWorkout(key: SessionKey): Promise<string> {
  const settings = await q.settings();
  const date = cairoDate();
  const week = Math.max(1, programWeek(settings.start_date, date));
  const session: Omit<WorkoutSession, "updated_at"> = {
    id: uuid(),
    session_key: key,
    date,
    started_at: new Date().toISOString(),
    finished_at: null,
    duration_seconds: null,
    warmup: [],
    skipped: [],
    swaps: {},
    incline_walk: false,
    notes: null,
    deleted: false,
  };
  await save("workout_sessions", session);
  const rows: Omit<SetLog, "updated_at">[] = [];
  for (const ex of SESSIONS[key].exercises) rows.push(...(await buildSetRows(ex, session, null, week)));
  await saveMany("set_logs", rows);
  return session.id;
}

/** An unfinished session started in the last 12 hours, if any. */
export async function activeSession(): Promise<WorkoutSession | undefined> {
  const cutoff = Date.now() - 12 * 3600 * 1000;
  return (await q.sessions()).find((s) => !s.finished_at && Date.parse(s.started_at) > cutoff);
}
