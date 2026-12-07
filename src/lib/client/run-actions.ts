"use client";
import { cairoDate } from "@/lib/dates";
import { DEFAULT_LAP_M } from "@/lib/run";
import type { Run } from "@/lib/types";
import { q, save } from "./store";
import { uuid } from "./workout-actions";

const creating = new Map<string, Promise<string>>();

/**
 * Create a run for today, reusing the lap length and kind of the last one.
 * Safe to call twice with the same id (React may run effects twice).
 */
export function startRun(id: string = uuid()): Promise<string> {
  let p = creating.get(id);
  if (!p) {
    p = createRun(id);
    creating.set(id, p);
  }
  return p;
}

async function createRun(id: string): Promise<string> {
  if (await q.run(id)) return id;
  const last = (await q.runs())[0];
  const run: Omit<Run, "updated_at"> = {
    id,
    date: cairoDate(),
    kind: last?.kind ?? "run",
    lap_m: last?.lap_m ?? DEFAULT_LAP_M,
    laps: 0,
    walk_laps: 0,
    lap_times: [],
    lap_kinds: [],
    timer_started_at: null,
    duration_seconds: null,
    deleted: false,
  };
  await save("runs", run);
  return run.id;
}

/** Read the stored row and apply a change computed from it (safe for rapid taps). */
export async function updateRun(id: string, change: (r: Run) => Partial<Run>): Promise<void> {
  const cur = await q.run(id);
  if (!cur) return;
  await save("runs", { ...cur, ...change(cur) });
}
