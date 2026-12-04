import type { Exercise, ExerciseType } from "@/data/program";
import { estimate1RM, suggestProgression, type Suggestion } from "./progression";
import type { SetLog, WorkoutSession } from "./types";

export interface LastPerformance {
  sessionId: string;
  date: string;
  sets: SetLog[];
}

/** Most recent other session where this exercise (and variant) had done sets. */
export function lastPerformance(
  sets: SetLog[],
  sessions: Map<string, Pick<WorkoutSession, "id" | "started_at" | "date" | "deleted">>,
  exerciseId: string,
  variant: string | null,
  excludeSessionId?: string,
  before?: string, // only sessions started before this instant (when editing old sessions)
): LastPerformance | null {
  const groups = new Map<string, SetLog[]>();
  for (const s of sets) {
    if (s.deleted || !s.done || s.exercise_id !== exerciseId || (s.variant ?? null) !== variant) continue;
    if (s.session_id === excludeSessionId) continue;
    const sess = sessions.get(s.session_id);
    if (!sess || sess.deleted) continue;
    if (before && sess.started_at >= before) continue;
    const g = groups.get(s.session_id) ?? [];
    g.push(s);
    groups.set(s.session_id, g);
  }
  let best: LastPerformance | null = null;
  for (const [sessionId, g] of groups) {
    const sess = sessions.get(sessionId)!;
    if (!best || sess.started_at > (sessions.get(best.sessionId)?.started_at ?? "")) {
      best = { sessionId, date: sess.date, sets: g.sort((a, b) => a.set_index - b.set_index) };
    }
  }
  return best;
}

/** "40 kg × 10, 10, 9" · "40×10, 42.5×8" · "12, 10 reps" · "25 s, 20 s" */
export function formatSets(sets: Pick<SetLog, "weight" | "reps" | "seconds">[], timed: boolean): string {
  if (!sets.length) return "";
  if (timed) return sets.map((s) => `${s.seconds ?? 0} s`).join(", ");
  const weights = sets.map((s) => s.weight ?? 0);
  if (weights.every((w) => w === 0)) return `${sets.map((s) => s.reps ?? 0).join(", ")} reps`;
  if (weights.every((w) => w === weights[0])) return `${weights[0]} kg × ${sets.map((s) => s.reps ?? 0).join(", ")}`;
  return sets.map((s) => `${s.weight ?? 0}×${s.reps ?? 0}`).join(", ");
}

export interface Prefill {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
}

/** Values to prefill for each planned set, from last time plus the progression rule. */
export function prefillSets(ex: Exercise, last: LastPerformance | null, count: number, suggestion: Suggestion): Prefill[] {
  return Array.from({ length: count }, (_, i) => {
    const prev = last?.sets[Math.min(i, (last?.sets.length ?? 1) - 1)];
    if (ex.timed) return { weight: null, reps: null, seconds: null };
    let weight = ex.type === "bodyweight" ? null : (prev?.weight ?? null);
    let reps = prev?.reps ?? ex.repMin ?? 8;
    if (suggestion.kind === "increase") {
      weight = suggestion.weight;
      reps = ex.repMin ?? reps;
    }
    return { weight, reps, seconds: null };
  });
}

export function suggestionFor(ex: Exercise, last: LastPerformance | null, week: number, increments: Partial<Record<ExerciseType, number>>): Suggestion {
  return suggestProgression(ex, last?.sets ?? [], { week, increments });
}

export interface PersonalBest {
  exerciseId: string;
  label: string;
}

/** Bests in this session compared with every earlier session. First-ever attempts don't count. */
export function personalBests(
  sessionSets: SetLog[],
  history: SetLog[],
  exercises: Record<string, Pick<Exercise, "name" | "timed" | "type">>,
  sessionStartedAt: string,
  sessions: Map<string, Pick<WorkoutSession, "started_at" | "deleted">>,
): PersonalBest[] {
  const out: PersonalBest[] = [];
  const byEx = new Map<string, SetLog[]>();
  for (const s of sessionSets) if (s.done && !s.deleted) byEx.set(s.exercise_id, [...(byEx.get(s.exercise_id) ?? []), s]);

  for (const [exId, mine] of byEx) {
    const ex = exercises[exId];
    if (!ex) continue;
    const prior = history.filter((h) => {
      if (h.exercise_id !== exId || !h.done || h.deleted || h.variant !== mine[0]!.variant) return false;
      const sess = sessions.get(h.session_id);
      return !!sess && !sess.deleted && sess.started_at < sessionStartedAt;
    });
    if (!prior.length) continue;
    if (ex.timed) {
      const best = Math.max(...mine.map((s) => s.seconds ?? 0));
      if (best > Math.max(...prior.map((s) => s.seconds ?? 0))) out.push({ exerciseId: exId, label: `${ex.name}: ${best} s` });
    } else if (ex.type === "bodyweight") {
      const best = Math.max(...mine.map((s) => s.reps ?? 0));
      if (best > Math.max(...prior.map((s) => s.reps ?? 0))) out.push({ exerciseId: exId, label: `${ex.name}: ${best} reps` });
    } else {
      const top = (arr: SetLog[]) => Math.max(...arr.map((s) => s.weight ?? 0));
      const e1 = (arr: SetLog[]) => Math.max(...arr.map((s) => estimate1RM(s.weight ?? 0, s.reps ?? 0)));
      if (top(mine) > top(prior)) out.push({ exerciseId: exId, label: `${ex.name}: ${top(mine)} kg` });
      else if (e1(mine) > e1(prior)) out.push({ exerciseId: exId, label: `${ex.name}: est. 1RM ${e1(mine)} kg` });
    }
  }
  return out;
}
