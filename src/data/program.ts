/**
 * The training program. Edit this file to change exercises, sets, rep ranges,
 * rest times, notes or images. It is the single source of truth for the plan;
 * the database only stores what you actually did.
 *
 * - `id` must stay stable once you have logged sets for an exercise, because
 *   history and progression are keyed on it. Renaming `name` is always safe.
 * - repMin/repMax are seconds when `timed` is true.
 * - repMin/repMax are null for "to 2 reps short of failure" sets.
 */

export type ExerciseType = "machine" | "dumbbell" | "cable" | "bodyweight";
export type SessionKey = "s1" | "s2" | "s3" | "s4";

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number;
  type: ExerciseType;
  optional: boolean;
  timed: boolean;
  supersetGroup?: string;
  note?: string;
  alternatives: string[];
  mediaPath?: string;
  /** Short form cues shown in the exercise sheet. */
  cues?: string[];
  /** Override the default weight increment (kg) for progression. */
  increment?: number;
  /** Set count changes by program week, e.g. 3 sets in weeks 1-2 then 4. */
  setsByWeek?: { fromWeek: number; sets: number }[];
  /** Shown once the top of the range is reached on all sets (bodyweight / timed). */
  harderVariation?: string;
}

export interface Session {
  key: SessionKey;
  name: string;
  focus: string;
  exercises: Exercise[];
  /** Offer the "15 min incline walk" checkbox after this session. */
  inclineWalk: boolean;
  banners?: { weeks: number[]; text: string }[];
}

export const WARMUP: string[] = [
  "Easy walking, 2 min",
  "Cat-cow",
  "World's greatest stretch",
  "Bodyweight squats, pause at the bottom",
];

export const TARGET_MINUTES = { soft: 75, hard: 90 } as const;

export const DELOAD_TEXT = "Deload week: do about two thirds of your sets.";

const ex = (e: Omit<Exercise, "optional" | "timed" | "alternatives"> & Partial<Exercise>): Exercise => ({
  optional: false,
  timed: false,
  alternatives: [],
  ...e,
});

export const SESSIONS: Record<SessionKey, Session> = {
  s1: {
    key: "s1",
    name: "Session 1",
    focus: "Push",
    inclineWalk: true,
    exercises: [
      ex({
        id: "incline-machine-press",
        name: "Incline machine chest press",
        sets: 3, repMin: 6, repMax: 10, restSeconds: 150, type: "machine",
        note: "Set the incline to about 30 degrees.",
        cues: ["Shoulder blades back and down", "Elbows about 45° from the body", "Control the lowering"],
        alternatives: ["Incline dumbbell press"],
      }),
      ex({
        id: "flat-machine-press",
        name: "Decline or flat machine chest press",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "machine",
        cues: ["Chest up, feet planted", "Press without locking out hard"],
        alternatives: ["Flat dumbbell press"],
      }),
      ex({
        id: "pec-deck",
        name: "Pec deck",
        sets: 2, repMin: 12, repMax: 15, restSeconds: 75, type: "machine",
        note: "Lower the handles slowly and feel the stretch.",
        cues: ["Slight bend in the elbows", "Squeeze for a second at the front"],
      }),
      ex({
        id: "lateral-raise",
        name: "Lateral raise (dumbbell or cable)",
        sets: 3, repMin: 12, repMax: 20, restSeconds: 60, type: "dumbbell",
        cues: ["Lead with the elbows", "Stop at shoulder height", "No swinging"],
        alternatives: ["Cable lateral raise"],
      }),
      ex({
        id: "triceps-pushdown",
        name: "Cable triceps pushdown",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 75, type: "cable",
        cues: ["Elbows pinned to your sides", "Full lockout at the bottom"],
      }),
      ex({
        id: "pushup-finisher",
        name: "Push-ups (finisher)",
        sets: 2, repMin: null, repMax: null, restSeconds: 60, type: "bodyweight",
        note: "Stop 2 reps short of failure.",
        cues: ["Body in one straight line", "Chest to a fist's height from the floor"],
        harderVariation: "Feet-elevated push-ups",
      }),
    ],
  },
  s2: {
    key: "s2",
    name: "Session 2",
    focus: "Pull",
    inclineWalk: false,
    exercises: [
      ex({
        id: "lat-pulldown",
        name: "Lat pulldown",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "machine",
        cues: ["Pull elbows down to your back pockets", "Chest up to the bar", "Slow on the way up"],
      }),
      ex({
        id: "row",
        name: "Chest-supported row or seated cable row",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "machine",
        cues: ["Squeeze shoulder blades together", "Don't shrug"],
        alternatives: ["Seated cable row"],
      }),
      ex({
        id: "face-pull",
        name: "Face pull",
        sets: 3, repMin: 12, repMax: 20, restSeconds: 60, type: "cable",
        cues: ["Rope to forehead height", "Pull the rope apart, thumbs back"],
      }),
      ex({
        id: "db-curl",
        name: "Dumbbell curl",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 75, type: "dumbbell",
        cues: ["Elbows still", "Lower slowly"],
      }),
      ex({
        id: "dead-hang",
        name: "Dead hang",
        sets: 2, repMin: 20, repMax: 40, restSeconds: 90, type: "bodyweight", timed: true,
        note: "Hang from the pull-up bar as long as possible (target 20-40 s).",
        cues: ["Full grip, thumbs around the bar", "Shoulders active, not shrugged to the ears"],
        harderVariation: "Scapular pull-ups, then pull-up negatives",
      }),
      ex({
        id: "cable-crunch",
        name: "Cable crunch",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 60, type: "cable", optional: true,
        cues: ["Crunch ribs toward hips", "Hips stay still"],
      }),
    ],
  },
  s3: {
    key: "s3",
    name: "Session 3",
    focus: "Legs and core",
    inclineWalk: true,
    banners: [
      { weeks: [1, 2], text: "Stop every set with 3+ reps left. Soreness is the enemy of consistency." },
    ],
    exercises: [
      ex({
        id: "hack-squat",
        name: "Hack squat",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 150, type: "machine",
        setsByWeek: [{ fromWeek: 3, sets: 4 }],
        note: "Heels slightly raised if hips are tight.",
        cues: ["Knees track over toes", "Go as deep as you control"],
      }),
      ex({
        id: "db-rdl",
        name: "Dumbbell Romanian deadlift",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "dumbbell",
        note: "Light. Keep the back flat and stop where the hamstrings stretch.",
        cues: ["Push hips back", "Dumbbells close to the legs"],
      }),
      ex({
        id: "leg-press",
        name: "Leg press",
        sets: 2, repMin: 10, repMax: 15, restSeconds: 120, type: "machine",
        setsByWeek: [{ fromWeek: 3, sets: 3 }],
        cues: ["Lower back stays on the pad", "Don't lock the knees"],
      }),
      ex({
        id: "leg-curl",
        name: "Lying or seated leg curl",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 75, type: "machine",
        cues: ["Hips down", "Squeeze at the top"],
      }),
      ex({
        id: "calf-raise",
        name: "Standing or machine calf raise",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 60, type: "machine",
        cues: ["Full stretch at the bottom", "Pause at the top"],
      }),
      ex({
        id: "plank",
        name: "Plank",
        sets: 2, repMin: 30, repMax: 60, restSeconds: 60, type: "bodyweight", timed: true, optional: true,
        cues: ["Squeeze glutes", "Ribs down"],
        harderVariation: "Long-lever plank (elbows further forward)",
      }),
    ],
  },
  s4: {
    key: "s4",
    name: "Session 4",
    focus: "Upper (calisthenics)",
    inclineWalk: true,
    exercises: [
      ex({
        id: "pushup-feet-elevated",
        name: "Push-ups, feet elevated",
        sets: 3, repMin: null, repMax: null, restSeconds: 15, type: "bodyweight", supersetGroup: "A",
        note: "Stop 2 reps short of failure. If too hard, feet on the floor.",
        cues: ["Body in one straight line", "Elbows about 45°"],
        alternatives: ["Push-ups, feet on the floor"],
        harderVariation: "Higher box, or add a slow 3 s lowering",
      }),
      ex({
        id: "inverted-row",
        name: "Inverted row",
        sets: 3, repMin: 8, repMax: 15, restSeconds: 90, type: "bodyweight", supersetGroup: "A",
        note: "Start with knees bent; straighten your legs to progress.",
        cues: ["Pull chest to the bar", "Body stays rigid"],
        harderVariation: "Straighter legs, then feet elevated",
      }),
      ex({
        id: "dips",
        name: "Dips (lean slightly forward)",
        sets: 3, repMin: 5, repMax: 8, restSeconds: 120, type: "bodyweight",
        note: "If shoulders complain, swap to bench dips or close-grip push-ups.",
        cues: ["Lean torso slightly forward", "Lower until upper arms are about parallel"],
        alternatives: ["Bench dips", "Close-grip push-ups"],
        harderVariation: "Slow 3 s negatives, then add weight",
      }),
      ex({
        id: "close-grip-pulldown",
        name: "Close-grip or neutral-grip lat pulldown",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "machine",
        cues: ["Elbows drive down and back", "Chest up"],
      }),
      ex({
        id: "shoulder-press",
        name: "Machine or dumbbell shoulder press",
        sets: 3, repMin: 8, repMax: 12, restSeconds: 120, type: "machine",
        cues: ["Ribs down", "Press slightly in front of the head"],
        alternatives: ["Dumbbell shoulder press"],
      }),
      ex({
        id: "s4-db-curl",
        name: "Dumbbell curl",
        sets: 2, repMin: 10, repMax: 15, restSeconds: 15, type: "dumbbell", supersetGroup: "B",
        cues: ["Elbows still", "Lower slowly"],
      }),
      ex({
        id: "overhead-triceps",
        name: "Overhead cable triceps extension",
        sets: 2, repMin: 10, repMax: 15, restSeconds: 75, type: "cable", supersetGroup: "B",
        cues: ["Elbows point forward", "Full stretch behind the head"],
      }),
      ex({
        id: "s4-lateral-raise",
        name: "Lateral raise",
        sets: 2, repMin: 12, repMax: 20, restSeconds: 60, type: "dumbbell",
        cues: ["Lead with the elbows", "Stop at shoulder height"],
      }),
      ex({
        id: "s4-dead-hang",
        name: "Dead hang",
        sets: 2, repMin: 20, repMax: 40, restSeconds: 90, type: "bodyweight", timed: true,
        note: "As long as possible.",
        cues: ["Full grip", "Shoulders active"],
        harderVariation: "Scapular pull-ups, then pull-up negatives",
      }),
      ex({
        id: "reverse-crunch",
        name: "Reverse crunch or dead bug",
        sets: 3, repMin: 10, repMax: 15, restSeconds: 60, type: "bodyweight", optional: true,
        cues: ["Lower back pressed down", "Move slowly"],
        alternatives: ["Dead bug"],
        harderVariation: "Hanging knee raises",
      }),
    ],
  },
};

/** Day of week (0 = Sunday) to scheduled session. */
export const WEEK_SCHEDULE: Record<number, SessionKey | "rest" | "optional"> = {
  0: "s1",
  1: "s2",
  2: "rest",
  3: "s3",
  4: "s4",
  5: "optional",
  6: "optional",
};

export const OPTIONAL_ACTIVITY = {
  label: "Optional activity",
  examples: "Padel, long walk or easy jog",
  minMinutes: 30,
  maxMinutes: 60,
};

export const SESSIONS_PER_WEEK = 4;

export const DEFAULT_INCREMENTS: Record<ExerciseType, number> = {
  dumbbell: 2.5,
  cable: 2.5,
  machine: 5,
  bodyweight: 0,
};

/** Every exercise across sessions, keyed by id. */
export const EXERCISES: Record<string, Exercise & { sessionKey: SessionKey }> = Object.fromEntries(
  Object.values(SESSIONS).flatMap((s) => s.exercises.map((e) => [e.id, { ...e, sessionKey: s.key }])),
);

export const SESSION_KEYS: SessionKey[] = ["s1", "s2", "s3", "s4"];
