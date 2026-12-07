"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { QueueEntry } from "@/lib/sync/queue";
import type { BodyMetric, DailyHabit, ExerciseMedia, Run, SetLog, UserSettings, WorkoutSession } from "@/lib/types";

interface LiftlyDB extends DBSchema {
  workout_sessions: { key: string; value: WorkoutSession; indexes: { by_date: string } };
  set_logs: { key: string; value: SetLog; indexes: { by_session: string; by_exercise: string } };
  body_metrics: { key: string; value: BodyMetric };
  daily_habits: { key: string; value: DailyHabit };
  runs: { key: string; value: Run; indexes: { by_date: string } };
  user_settings: { key: string; value: UserSettings };
  exercise_media: { key: string; value: ExerciseMedia };
  queue: { key: string; value: QueueEntry };
  meta: { key: string; value: { key: string; value: unknown } };
}

let dbp: Promise<IDBPDatabase<LiftlyDB>> | null = null;

export function idb(): Promise<IDBPDatabase<LiftlyDB>> {
  if (!dbp) {
    dbp = openDB<LiftlyDB>("liftly", 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const ws = db.createObjectStore("workout_sessions", { keyPath: "id" });
          ws.createIndex("by_date", "date");
          const sl = db.createObjectStore("set_logs", { keyPath: "id" });
          sl.createIndex("by_session", "session_id");
          sl.createIndex("by_exercise", "exercise_id");
          db.createObjectStore("body_metrics", { keyPath: "id" });
          db.createObjectStore("daily_habits", { keyPath: "id" });
          db.createObjectStore("user_settings", { keyPath: "id" });
          db.createObjectStore("exercise_media", { keyPath: "id" });
          db.createObjectStore("queue", { keyPath: "key" });
          db.createObjectStore("meta", { keyPath: "key" });
        }
        if (oldVersion < 2) {
          db.createObjectStore("runs", { keyPath: "id" }).createIndex("by_date", "date");
        }
      },
      blocked() {
        // Another tab holds an old version: reload so the new schema can open.
        location.reload();
      },
      blocking() {
        // A newer version is waiting on this tab: let go by reloading into it.
        location.reload();
      },
    });
  }
  return dbp;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await idb()).get("meta", key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await idb()).put("meta", { key, value });
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* not supported */
  }
}
