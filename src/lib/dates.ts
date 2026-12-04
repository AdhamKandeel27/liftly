/**
 * Date helpers. All calendar logic works on "YYYY-MM-DD" strings in the
 * Africa/Cairo timezone, so DST and the device's own timezone never shift days.
 */

export const TIMEZONE = "Africa/Cairo";

export type DateStr = string; // YYYY-MM-DD

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar date in Cairo for an instant. */
export function cairoDate(at: Date = new Date()): DateStr {
  return fmt.format(at); // en-CA formats as YYYY-MM-DD
}

function toUtc(d: DateStr): number {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, day);
}

function fromUtc(ms: number): DateStr {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: DateStr, n: number): DateStr {
  return fromUtc(toUtc(d) + n * 86_400_000);
}

/** b - a in whole days. */
export function daysBetween(a: DateStr, b: DateStr): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday. */
export function dayOfWeek(d: DateStr): number {
  return new Date(toUtc(d)).getUTCDay();
}

/** The Sunday that starts the week containing d (weeks start on Sunday). */
export function weekStart(d: DateStr): DateStr {
  return addDays(d, -dayOfWeek(d));
}

/** Default program start: today if it is Sunday, otherwise the next Sunday. */
export function nextSunday(today: DateStr): DateStr {
  const dow = dayOfWeek(today);
  return dow === 0 ? today : addDays(today, 7 - dow);
}

/**
 * Program week number (1-based). Returns 0 before the start date.
 * Week 1 is the 7 days starting on the start date.
 */
export function programWeek(startDate: DateStr | null | undefined, today: DateStr): number {
  if (!startDate) return 0;
  const diff = daysBetween(startDate, today);
  if (diff < 0) return 0;
  return Math.floor(diff / 7) + 1;
}

/** Deload in week 7 and every 7th week after (14, 21, ...). */
export function isDeloadWeek(week: number): boolean {
  return week > 0 && week % 7 === 0;
}

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatDate(d: DateStr, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(toUtc(d)));
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}
