import { SESSION_KEYS, SESSIONS_PER_WEEK, WEEK_SCHEDULE, type SessionKey } from "@/data/program";
import { addDays, dayOfWeek, daysBetween, weekStart, type DateStr } from "./dates";

export type DayPlan = SessionKey | "rest" | "optional";

/** Minimal shape needed for schedule logic. */
export interface DoneSession {
  session_key: SessionKey;
  date: DateStr;
}

export function plannedFor(date: DateStr): DayPlan {
  return WEEK_SCHEDULE[dayOfWeek(date)] ?? "rest";
}

export function isSessionKey(p: DayPlan): p is SessionKey {
  return p !== "rest" && p !== "optional";
}

/** The weekday a session is scheduled on (0 = Sunday). */
export function scheduledDow(key: SessionKey): number {
  for (const [dow, plan] of Object.entries(WEEK_SCHEDULE)) if (plan === key) return Number(dow);
  return 0;
}

function inWeek(d: DateStr, ws: DateStr): boolean {
  const diff = daysBetween(ws, d);
  return diff >= 0 && diff < 7;
}

/** Session keys completed in the week (Sun-Sat) containing `day`. */
export function completedKeysInWeek(day: DateStr, done: DoneSession[]): Set<SessionKey> {
  const ws = weekStart(day);
  return new Set(done.filter((s) => inWeek(s.date, ws)).map((s) => s.session_key));
}

/**
 * Sessions scheduled earlier this week (before today, on or after the program
 * start) that have not been completed on any day this week.
 */
export function missedSessions(today: DateStr, done: DoneSession[], startDate: DateStr | null): SessionKey[] {
  const ws = weekStart(today);
  const completed = completedKeysInWeek(today, done);
  const missed: SessionKey[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    if (daysBetween(d, today) <= 0) break; // only days strictly before today
    if (startDate && daysBetween(startDate, d) < 0) continue;
    const plan = plannedFor(d);
    if (isSessionKey(plan) && !completed.has(plan)) missed.push(plan);
  }
  return missed;
}

export interface TodayPlan {
  planned: DayPlan;
  /** Today's scheduled session is already done (this week). */
  plannedDone: boolean;
  missed: SessionKey[];
  /** What the big card should offer. null = nothing to do (rest / all done). */
  suggestion: SessionKey | null;
  /** The suggestion is a make-up for a missed session. */
  isMakeUp: boolean;
}

export function todayPlan(today: DateStr, done: DoneSession[], startDate: DateStr | null): TodayPlan {
  const planned = plannedFor(today);
  const completed = completedKeysInWeek(today, done);
  const missed = missedSessions(today, done, startDate);
  const beforeStart = !!startDate && daysBetween(startDate, today) < 0;

  if (isSessionKey(planned) && !beforeStart) {
    const plannedDone = completed.has(planned);
    if (!plannedDone) return { planned, plannedDone, missed, suggestion: planned, isMakeUp: false };
    return { planned, plannedDone, missed, suggestion: null, isMakeUp: false };
  }
  const first = missed[0] ?? null;
  return { planned, plannedDone: false, missed, suggestion: first, isMakeUp: first !== null };
}

export type DayState = "done" | "planned" | "missed" | "rest" | "optional" | "optional-done";

export interface WeekDay {
  date: DateStr;
  plan: DayPlan;
  state: DayState;
  isToday: boolean;
}

/** The Sunday-to-Saturday strip for the week containing `today`. */
export function weekStrip(
  today: DateStr,
  done: DoneSession[],
  startDate: DateStr | null,
  activityDates: Set<DateStr> = new Set(),
): WeekDay[] {
  const ws = weekStart(today);
  const completed = completedKeysInWeek(today, done);
  const doneDates = new Set(done.map((s) => s.date));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(ws, i);
    const plan = plannedFor(date);
    const isToday = date === today;
    const past = daysBetween(date, today) > 0;
    const beforeStart = !!startDate && daysBetween(startDate, date) < 0;
    let state: DayState;
    if (doneDates.has(date)) state = "done";
    else if (plan === "optional") state = activityDates.has(date) ? "optional-done" : "optional";
    else if (plan === "rest" || beforeStart) state = "rest";
    else if (past) state = completed.has(plan) ? "rest" : "missed"; // made up later in the week = not missed
    else state = "planned";
    return { date, plan, state, isToday };
  });
}

/** Distinct sessions completed this week, capped at SESSIONS_PER_WEEK. */
export function weeklyProgress(today: DateStr, done: DoneSession[]): { done: number; target: number } {
  const n = completedKeysInWeek(today, done).size;
  return { done: Math.min(n, SESSIONS_PER_WEEK), target: SESSIONS_PER_WEEK };
}

/** Sessions completed per week from the program start week up to this week. */
export function weeklyHistory(
  today: DateStr,
  done: DoneSession[],
  startDate: DateStr | null,
  maxWeeks = 26,
): { weekStart: DateStr; count: number }[] {
  const thisWeek = weekStart(today);
  let first = startDate ? weekStart(startDate) : thisWeek;
  if (daysBetween(first, thisWeek) < 0) first = thisWeek;
  const totalWeeks = Math.floor(daysBetween(first, thisWeek) / 7) + 1;
  const weeks = Math.min(totalWeeks, maxWeeks);
  const out: { weekStart: DateStr; count: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i);
    const keys = new Set(done.filter((s) => inWeek(s.date, ws)).map((s) => s.session_key));
    out.push({ weekStart: ws, count: Math.min(keys.size, SESSIONS_PER_WEEK) });
  }
  return out;
}

export { SESSION_KEYS };
