"use client";
import { wins } from "@/lib/sync/lww";
import { enqueue, type QueueStore, type QueueEntry } from "@/lib/sync/queue";
import {
  DEFAULT_SETTINGS,
  SETTINGS_ID,
  TABLES,
  type Run,
  type SetLog,
  type TableName,
  type TableRows,
  type UserSettings,
  type WorkoutSession,
} from "@/lib/types";
import { idb } from "./idb";

/* ---------- change notifications ---------- */

type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function getVersion(): number {
  return version;
}
function emit() {
  version++;
  for (const l of listeners) l();
}

let afterWrite: (() => void) | null = null;
/** The sync client registers itself here to push soon after local writes. */
export function onLocalWrite(fn: () => void) {
  afterWrite = fn;
}

/* ---------- queue store backed by IndexedDB ---------- */

export const idbQueue: QueueStore = {
  async all() {
    return (await idb()).getAll("queue");
  },
  async get(key) {
    return (await idb()).get("queue", key);
  },
  async put(e) {
    await (await idb()).put("queue", e);
  },
  async delete(key) {
    await (await idb()).delete("queue", key);
  },
};

/* ---------- writes: local first, then queue ---------- */

export function now(): string {
  return new Date().toISOString();
}

export async function save<T extends TableName>(table: T, row: Omit<TableRows[T], "updated_at"> & { updated_at?: string }): Promise<TableRows[T]> {
  const full = { ...row, updated_at: now() } as TableRows[T];
  const db = await idb();
  await db.put(table as never, full as never);
  await enqueue(idbQueue, table, full as unknown as QueueEntry["row"]);
  emit();
  afterWrite?.();
  return full;
}

export async function saveMany<T extends TableName>(table: T, rows: Array<Omit<TableRows[T], "updated_at">>): Promise<void> {
  if (!rows.length) return;
  const stamp = now();
  const db = await idb();
  const tx = db.transaction(table as never, "readwrite");
  const store = tx.objectStore(table as never);
  await Promise.all(rows.map((r) => store.put({ ...r, updated_at: stamp } as never)));
  await tx.done;
  for (const r of rows) await enqueue(idbQueue, table, { ...(r as object), updated_at: stamp } as QueueEntry["row"]);
  emit();
  afterWrite?.();
}

/** Merge a partial change into the row as currently stored (safe for rapid taps). */
export async function patch<T extends TableName>(table: T, id: string, changes: Partial<TableRows[T]>): Promise<void> {
  const db = await idb();
  const cur = (await db.get(table as never, id as never)) as TableRows[T] | undefined;
  if (!cur) return;
  await save(table, { ...cur, ...changes });
}

/** Soft delete (tombstone) so the deletion syncs. */
export async function remove<T extends TableName>(table: T, id: string): Promise<void> {
  const db = await idb();
  const cur = (await db.get(table as never, id as never)) as TableRows[T] | undefined;
  if (!cur || cur.deleted) return;
  await save(table, { ...cur, deleted: true });
}

/** Merge rows from the server, last-write-wins per row. */
export async function applyRemote(table: TableName, rows: Record<string, unknown>[]): Promise<void> {
  const db = await idb();
  const tx = db.transaction(table as never, "readwrite");
  const store = tx.objectStore(table as never);
  let changed = false;
  for (const r of rows) {
    const row = normalizeRemote(table, r);
    const cur = (await store.get(row.id as never)) as { id: string; updated_at: string } | undefined;
    if (wins(row as { id: string; updated_at: string }, cur)) {
      await store.put(row as never);
      changed = true;
    }
  }
  await tx.done;
  if (changed) emit();
}

/** Postgres returns numerics as numbers, but normalise just in case. */
function normalizeRemote(table: TableName, r: Record<string, unknown>): Record<string, unknown> {
  const out = { ...r };
  const nums: Partial<Record<TableName, string[]>> = {
    set_logs: ["weight"],
    body_metrics: ["weight", "waist"],
    user_settings: ["body_weight", "height_cm"],
    runs: ["lap_m"],
  };
  for (const k of nums[table] ?? []) if (typeof out[k] === "string") out[k] = Number(out[k]);
  return out;
}

/* ---------- reads ---------- */

async function all<T extends TableName>(table: T): Promise<TableRows[T][]> {
  const rows = (await (await idb()).getAll(table as never)) as TableRows[T][];
  return rows.filter((r) => !r.deleted);
}

export const q = {
  all,
  async settings(): Promise<UserSettings> {
    const s = (await (await idb()).get("user_settings", SETTINGS_ID)) as UserSettings | undefined;
    return s && !s.deleted ? { ...DEFAULT_SETTINGS, ...s } : { ...DEFAULT_SETTINGS, updated_at: new Date(0).toISOString() };
  },
  async hasSettings(): Promise<boolean> {
    const s = await (await idb()).get("user_settings", SETTINGS_ID);
    return !!s && !s.deleted && !!s.start_date;
  },
  async session(id: string): Promise<WorkoutSession | undefined> {
    const s = await (await idb()).get("workout_sessions", id);
    return s && !s.deleted ? s : undefined;
  },
  async sessions(): Promise<WorkoutSession[]> {
    return (await all("workout_sessions")).sort((a, b) => b.started_at.localeCompare(a.started_at));
  },
  async finishedSessions(): Promise<WorkoutSession[]> {
    return (await q.sessions()).filter((s) => s.finished_at);
  },
  async setsForSession(sessionId: string): Promise<SetLog[]> {
    const rows = await (await idb()).getAllFromIndex("set_logs", "by_session", sessionId);
    return rows.filter((r) => !r.deleted).sort((a, b) => a.set_index - b.set_index);
  },
  async setsForExercise(exerciseId: string): Promise<SetLog[]> {
    const rows = await (await idb()).getAllFromIndex("set_logs", "by_exercise", exerciseId);
    return rows.filter((r) => !r.deleted);
  },
  async run(id: string): Promise<Run | undefined> {
    const r = await (await idb()).get("runs", id);
    return r && !r.deleted ? r : undefined;
  },
  /** Newest first. */
  async runs(): Promise<Run[]> {
    return (await all("runs")).sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));
  },
  async media(): Promise<Record<string, string>> {
    const rows = await all("exercise_media");
    return Object.fromEntries(rows.map((r) => [r.id, r.path]));
  },
  async pendingCount(): Promise<number> {
    return (await idb()).count("queue");
  },
};

/* ---------- export / import / reset ---------- */

export async function exportAll(): Promise<Record<string, unknown>> {
  const db = await idb();
  const data: Record<string, unknown> = { app: "liftly", version: 1, exported_at: now() };
  for (const t of TABLES) data[t] = await db.getAll(t as never);
  return data;
}

export async function importAll(data: unknown): Promise<number> {
  if (typeof data !== "object" || data === null || (data as { app?: unknown }).app !== "liftly") {
    throw new Error("Not a Liftly export file.");
  }
  let n = 0;
  for (const t of TABLES) {
    const rows = (data as Record<string, unknown>)[t];
    if (!Array.isArray(rows)) continue;
    const valid = rows.filter((r): r is TableRows[typeof t] => typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string");
    await saveMany(t, valid);
    n += valid.length;
  }
  return n;
}

/** Tombstone all workout data, runs, metrics and habits (images are kept). */
export async function resetAll(): Promise<void> {
  const db = await idb();
  for (const t of ["workout_sessions", "set_logs", "body_metrics", "daily_habits", "runs", "user_settings"] as const) {
    const rows = (await db.getAll(t as never)) as Array<TableRows[typeof t]>;
    await saveMany(t, rows.filter((r) => !r.deleted).map((r) => ({ ...r, deleted: true })));
  }
}

/** Put a row the server already stored (e.g. media upload) without re-queueing it. */
export async function putLocalOnly<T extends TableName>(table: T, row: TableRows[T]): Promise<void> {
  await (await idb()).put(table as never, row as never);
  emit();
}
