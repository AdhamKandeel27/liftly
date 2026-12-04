import { DEFAULT_INCREMENTS, type Exercise, type ExerciseType } from "@/data/program";
import { isDeloadWeek } from "./dates";

export interface LoggedSet {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  done: boolean;
}

export type Suggestion =
  | { kind: "first-time"; text: string }
  | { kind: "increase"; weight: number; text: string }
  | { kind: "hold"; weight: number | null; text: string }
  | { kind: "add-reps"; text: string }
  | { kind: "add-seconds"; text: string }
  | { kind: "harder-variation"; text: string };

type ExerciseLike = Pick<Exercise, "sets" | "repMin" | "repMax" | "type" | "timed" | "increment" | "harderVariation" | "setsByWeek">;

/** Increment precedence: exercise override > settings per type > built-in default. */
export function incrementFor(ex: Pick<Exercise, "increment" | "type">, settings: Partial<Record<ExerciseType, number>> = {}): number {
  if (typeof ex.increment === "number") return ex.increment;
  const fromSettings = settings[ex.type];
  if (typeof fromSettings === "number" && fromSettings > 0) return fromSettings;
  return DEFAULT_INCREMENTS[ex.type];
}

/** Planned working sets for a program week (handles setsByWeek). */
export function setsForWeek(ex: Pick<Exercise, "sets" | "setsByWeek">, week: number): number {
  let sets = ex.sets;
  for (const rule of [...(ex.setsByWeek ?? [])].sort((a, b) => a.fromWeek - b.fromWeek)) {
    if (week >= rule.fromWeek) sets = rule.sets;
  }
  return sets;
}

/** Sets to show by default: about two thirds in a deload week. */
export function defaultSetCount(ex: Pick<Exercise, "sets" | "setsByWeek">, week: number): number {
  const sets = setsForWeek(ex, week);
  return isDeloadWeek(week) ? Math.max(1, Math.round((sets * 2) / 3)) : sets;
}

function roundToIncrement(w: number): number {
  return Math.round(w * 100) / 100;
}

/**
 * Pure progression rule.
 *
 * Weighted moves: if every working set last time hit the top of the rep range
 * (and at least the planned number of sets was done), suggest adding the
 * smallest increment. Otherwise keep the weight and beat the reps.
 *
 * Bodyweight / timed moves: add reps (or seconds) first; once every set is at
 * the top of the range, show the harder variation as a hint.
 */
export function suggestProgression(
  ex: ExerciseLike,
  last: LoggedSet[],
  opts: { week?: number; increments?: Partial<Record<ExerciseType, number>> } = {},
): Suggestion {
  const work = last.filter((s) => s.done && ((ex.timed ? s.seconds : s.reps) ?? 0) > 0);
  if (work.length === 0) {
    const text = ex.timed
      ? "First time: hold as long as you can with good form."
      : ex.type === "bodyweight"
        ? "First time: find your reps, stop 2 short of failure."
        : "First time: pick a weight you can do with good form.";
    return { kind: "first-time", text };
  }

  const planned = setsForWeek(ex, opts.week ?? 1);
  const value = (s: LoggedSet) => (ex.timed ? s.seconds : s.reps) ?? 0;
  const top = ex.repMax;
  const allAtTop = top !== null && work.length >= planned && work.every((s) => value(s) >= top);

  if (ex.timed) {
    if (allAtTop) {
      return ex.harderVariation
        ? { kind: "harder-variation", text: `Top of the range on all sets. Next: ${ex.harderVariation}.` }
        : { kind: "add-seconds", text: "Top of the range. Keep adding time." };
    }
    const best = Math.max(...work.map(value));
    return { kind: "add-seconds", text: `Beat ${best} s on at least one set.` };
  }

  if (ex.type === "bodyweight") {
    if (top === null) {
      const total = work.reduce((a, s) => a + value(s), 0);
      return { kind: "add-reps", text: `Beat ${total} total reps, still 2 short of failure.` };
    }
    if (allAtTop) {
      return ex.harderVariation
        ? { kind: "harder-variation", text: `All sets at ${top}. Try: ${ex.harderVariation}.` }
        : { kind: "add-reps", text: `All sets at ${top}. Add reps or slow down the lowering.` };
    }
    return { kind: "add-reps", text: `Add a rep on any set (aim for ${top}).` };
  }

  const weights = work.map((s) => s.weight ?? 0);
  const heaviest = Math.max(...weights);
  if (allAtTop) {
    const inc = incrementFor(ex, opts.increments);
    const next = roundToIncrement(heaviest + inc);
    return { kind: "increase", weight: next, text: `Hit ${top} on every set. Go up to ${next} kg.` };
  }
  return {
    kind: "hold",
    weight: heaviest || null,
    text: top !== null ? `Stay at ${heaviest} kg and reach ${top} reps on every set.` : `Stay at ${heaviest} kg.`,
  };
}

/** Epley estimated one-rep max. */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}
