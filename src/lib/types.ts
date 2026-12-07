import type { ExerciseType, SessionKey } from "@/data/program";

/** Every synced row carries these. updated_at drives last-write-wins. */
export interface SyncFields {
  id: string;
  updated_at: string; // ISO timestamp set by the client that made the change
  deleted: boolean;
}

export interface WorkoutSession extends SyncFields {
  session_key: SessionKey;
  date: string; // YYYY-MM-DD (Cairo)
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  warmup: boolean[];
  skipped: string[]; // exercise ids skipped
  swaps: Record<string, string>; // exercise id -> alternative name
  incline_walk: boolean;
  notes: string | null;
}

export interface SetLog extends SyncFields {
  session_id: string;
  exercise_id: string;
  variant: string | null; // alternative used, null = main exercise
  set_index: number;
  weight: number | null; // kg
  reps: number | null;
  seconds: number | null;
  done: boolean;
  date: string; // denormalised from the session for fast history queries
}

export interface BodyMetric extends SyncFields {
  date: string; // id === date: one entry per day
  weight: number | null;
  waist: number | null;
}

export interface DailyHabit extends SyncFields {
  date: string; // id === date
  protein: boolean;
  steps: boolean;
  sleep: boolean;
  activity_done: boolean;
  activity_minutes: number | null;
  /** Step count for the day, typed in by hand. Missing on rows from before it existed. */
  steps_count?: number | null;
}

export type LapKind = "run" | "walk";

/** A session on a track, logged by laps. One session can mix running and walking laps. */
export interface Run extends SyncFields {
  date: string; // YYYY-MM-DD (Cairo)
  /** The tab that is selected: which counter the Lap button adds to. */
  kind: LapKind;
  lap_m: number; // metres per lap
  laps: number; // running laps
  /** Walking laps. Missing on rows from before walking had its own count. */
  walk_laps?: number | null;
  /** Elapsed timer seconds at each lap tapped while the timer ran. */
  lap_times: number[];
  /** Whether each timed lap (same order as lap_times) was run or walked; missing = run. */
  lap_kinds?: LapKind[] | null;
  /** When the timer was last started; null while the timer is stopped. */
  timer_started_at: string | null;
  /** Time banked while stopped (timer) or typed in by hand. */
  duration_seconds: number | null;
}

export interface UserSettings extends SyncFields {
  start_date: string | null;
  body_weight: number; // starting body weight, kg
  height_cm: number;
  units: "kg";
  theme: "dark" | "light";
  increments: Partial<Record<ExerciseType, number>>;
  milestones: Record<string, boolean>;
}

export interface ExerciseMedia extends SyncFields {
  path: string; // object path inside the exercise-media bucket; id === exercise id
}

export interface TableRows {
  workout_sessions: WorkoutSession;
  set_logs: SetLog;
  body_metrics: BodyMetric;
  daily_habits: DailyHabit;
  runs: Run;
  user_settings: UserSettings;
  exercise_media: ExerciseMedia;
}

export type TableName = keyof TableRows;

/** Order matters: parents before children when pushing. */
export const TABLES: TableName[] = [
  "user_settings",
  "workout_sessions",
  "set_logs",
  "body_metrics",
  "daily_habits",
  "runs",
  "exercise_media",
];

export const SETTINGS_ID = "me";

export const DEFAULT_SETTINGS: Omit<UserSettings, "updated_at"> = {
  id: SETTINGS_ID,
  deleted: false,
  start_date: null,
  body_weight: 105,
  height_cm: 178,
  units: "kg",
  theme: "dark",
  increments: {},
  milestones: {},
};
