import type { LapKind, Run } from "@/lib/types";

/** The track you usually run on. Used until you log a run with another lap length. */
export const DEFAULT_LAP_M = 440;

type RunTime = Pick<Run, "timer_started_at" | "duration_seconds">;
type RunLaps = Pick<Run, "laps" | "walk_laps">;
type RunState = RunTime & RunLaps & Pick<Run, "lap_times" | "lap_kinds">;

/** Laps of one kind. */
export function lapCount(r: RunLaps, kind: LapKind): number {
  return Math.max(0, kind === "run" ? r.laps : (r.walk_laps ?? 0));
}

export function totalLaps(r: RunLaps): number {
  return lapCount(r, "run") + lapCount(r, "walk");
}

/** Distance in kilometres: all laps, or only one kind. */
export function runKm(r: RunLaps & Pick<Run, "lap_m">, kind?: LapKind): number {
  const laps = kind ? lapCount(r, kind) : totalLaps(r);
  return (laps * Math.max(0, r.lap_m)) / 1000;
}

export function formatKm(km: number): string {
  return km.toFixed(2);
}

/** "Run", "Walk" or "Run + walk", from which laps were logged (the selected tab if none). */
export function runLabel(r: RunLaps & Pick<Run, "kind">): string {
  const run = lapCount(r, "run") > 0;
  const walk = lapCount(r, "walk") > 0;
  if (run && walk) return "Run + walk";
  if (run) return "Run";
  if (walk) return "Walk";
  return r.kind === "walk" ? "Walk" : "Run";
}

/** Seconds on the clock at `now`: banked time plus the running stretch. */
export function runElapsed(r: RunTime, now: number = Date.now()): number {
  const banked = r.duration_seconds ?? 0;
  if (!r.timer_started_at) return banked;
  return banked + Math.max(0, (now - Date.parse(r.timer_started_at)) / 1000);
}

export function isTimerRunning(r: RunTime): boolean {
  return !!r.timer_started_at;
}

/** Minutes and seconds per km, e.g. "6:05". Null without both time and distance. */
export function pacePerKm(seconds: number, km: number): string | null {
  if (!(seconds > 0) || !(km > 0)) return null;
  const s = Math.round(seconds / km);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------- transitions (pure, applied to the stored row) ---------- */

export function startTimer(r: RunState, now: number = Date.now()): Partial<Run> {
  if (r.timer_started_at) return {};
  return { timer_started_at: new Date(now).toISOString() };
}

export function stopTimer(r: RunState, now: number = Date.now()): Partial<Run> {
  if (!r.timer_started_at) return {};
  return { timer_started_at: null, duration_seconds: Math.round(runElapsed(r, now)) };
}

/** Kind of each timed lap, filled in as "run" for rows saved before kinds existed. */
export function timedLapKinds(r: Pick<Run, "lap_times" | "lap_kinds">): LapKind[] {
  return r.lap_times.map((_, i) => r.lap_kinds?.[i] ?? "run");
}

/** One more lap of `kind`; while the timer runs, also records its split. */
export function addLap(r: RunState, kind: LapKind, now: number = Date.now()): Partial<Run> {
  const changes: Partial<Run> = kind === "run" ? { laps: lapCount(r, "run") + 1 } : { walk_laps: lapCount(r, "walk") + 1 };
  if (r.timer_started_at) {
    changes.lap_times = [...r.lap_times, Math.round(runElapsed(r, now))];
    changes.lap_kinds = [...timedLapKinds(r), kind];
  }
  return changes;
}

/**
 * Set the lap count of one kind. Lowering it below the number of timed laps
 * of that kind drops the latest of those timed laps, so the list never shows
 * more laps than were counted.
 */
export function setLapCount(r: RunState, kind: LapKind, n: number): Partial<Run> {
  const count = Math.max(0, Math.round(n));
  const changes: Partial<Run> = kind === "run" ? { laps: count } : { walk_laps: count };
  const kinds = timedLapKinds(r);
  let extra = kinds.filter((k) => k === kind).length - count;
  if (extra > 0) {
    const times = [...r.lap_times];
    for (let i = kinds.length - 1; i >= 0 && extra > 0; i--) {
      if (kinds[i] === kind) {
        kinds.splice(i, 1);
        times.splice(i, 1);
        extra--;
      }
    }
    changes.lap_times = times;
    changes.lap_kinds = kinds;
  }
  return changes;
}

export function resetTimer(): Partial<Run> {
  return { timer_started_at: null, duration_seconds: null, lap_times: [], lap_kinds: [] };
}

/** Each timed lap's own time, from the cumulative lap_times. */
export function lapSplits(lapTimes: number[]): number[] {
  return lapTimes.map((t, i) => t - (i > 0 ? lapTimes[i - 1]! : 0));
}

/** A run with nothing in it: no laps and no time. */
export function isEmptyRun(r: RunState): boolean {
  return totalLaps(r) <= 0 && !r.duration_seconds && !r.timer_started_at;
}
