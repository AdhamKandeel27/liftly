import type { TableName } from "@/lib/types";
import { TABLES } from "@/lib/types";

type ColType = "text" | "uuid" | "date" | "ts" | "num" | "int" | "bool" | "json-array" | "json-object";
interface Col {
  type: ColType;
  nullable?: boolean;
}

const base = { updated_at: { type: "ts" }, deleted: { type: "bool" } } satisfies Record<string, Col>;

export const COLUMNS: Record<TableName, Record<string, Col>> = {
  user_settings: {
    id: { type: "text" },
    start_date: { type: "date", nullable: true },
    body_weight: { type: "num" },
    height_cm: { type: "num" },
    units: { type: "text" },
    theme: { type: "text" },
    increments: { type: "json-object" },
    milestones: { type: "json-object" },
    ...base,
  },
  workout_sessions: {
    id: { type: "uuid" },
    session_key: { type: "text" },
    date: { type: "date" },
    started_at: { type: "ts" },
    finished_at: { type: "ts", nullable: true },
    duration_seconds: { type: "int", nullable: true },
    warmup: { type: "json-array" },
    skipped: { type: "json-array" },
    swaps: { type: "json-object" },
    incline_walk: { type: "bool" },
    notes: { type: "text", nullable: true },
    ...base,
  },
  set_logs: {
    id: { type: "uuid" },
    session_id: { type: "uuid" },
    exercise_id: { type: "text" },
    variant: { type: "text", nullable: true },
    set_index: { type: "int" },
    weight: { type: "num", nullable: true },
    reps: { type: "int", nullable: true },
    seconds: { type: "int", nullable: true },
    done: { type: "bool" },
    date: { type: "date" },
    ...base,
  },
  body_metrics: {
    id: { type: "text" },
    date: { type: "date" },
    weight: { type: "num", nullable: true },
    waist: { type: "num", nullable: true },
    ...base,
  },
  daily_habits: {
    id: { type: "text" },
    date: { type: "date" },
    protein: { type: "bool" },
    steps: { type: "bool" },
    sleep: { type: "bool" },
    activity_done: { type: "bool" },
    activity_minutes: { type: "int", nullable: true },
    steps_count: { type: "int", nullable: true },
    ...base,
  },
  runs: {
    id: { type: "uuid" },
    date: { type: "date" },
    kind: { type: "text" },
    lap_m: { type: "num" },
    laps: { type: "int" },
    walk_laps: { type: "int", nullable: true },
    lap_times: { type: "json-array" },
    lap_kinds: { type: "json-array", nullable: true },
    timer_started_at: { type: "ts", nullable: true },
    duration_seconds: { type: "int", nullable: true },
    ...base,
  },
  exercise_media: {
    id: { type: "text" },
    path: { type: "text" },
    ...base,
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function valid(type: ColType, v: unknown): boolean {
  switch (type) {
    case "text":
      return typeof v === "string" && v.length <= 2000;
    case "uuid":
      return typeof v === "string" && UUID.test(v);
    case "date":
      return typeof v === "string" && DATE.test(v);
    case "ts":
      return typeof v === "string" && !Number.isNaN(Date.parse(v));
    case "num":
      return typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 10000;
    case "int":
      return typeof v === "number" && Number.isInteger(v) && Math.abs(v) < 1_000_000;
    case "bool":
      return typeof v === "boolean";
    case "json-array":
      return Array.isArray(v) && JSON.stringify(v).length < 20_000;
    case "json-object":
      return typeof v === "object" && v !== null && !Array.isArray(v) && JSON.stringify(v).length < 20_000;
  }
}

export function isTable(t: unknown): t is TableName {
  return typeof t === "string" && (TABLES as string[]).includes(t);
}

/**
 * Keep only known columns with valid values. Returns null if a required
 * column is missing or invalid, so bad rows are dropped, never stored.
 */
export function sanitizeRow(table: TableName, row: unknown): Record<string, unknown> | null {
  if (typeof row !== "object" || row === null) return null;
  const src = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [name, col] of Object.entries(COLUMNS[table])) {
    const v = src[name];
    if (v === null || v === undefined) {
      if (col.nullable) {
        out[name] = null;
        continue;
      }
      return null;
    }
    if (!valid(col.type, v)) return null;
    out[name] = v;
  }
  return out;
}
