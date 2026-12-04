import { describe, expect, it } from "vitest";
import { addDays, cairoDate, dayOfWeek, isDeloadWeek, nextSunday, programWeek, weekStart } from "@/lib/dates";
import { missedSessions, plannedFor, todayPlan, weekStrip, weeklyHistory, weeklyProgress, type DoneSession } from "@/lib/schedule";

// 2026-11-29 is a Sunday.
const SUN = "2026-11-29";
const MON = addDays(SUN, 1);
const TUE = addDays(SUN, 2);
const WED = addDays(SUN, 3);
const THU = addDays(SUN, 4);
const FRI = addDays(SUN, 5);
const SAT = addDays(SUN, 6);

describe("dates", () => {
  it("knows the weekday and week start (Sunday)", () => {
    expect(dayOfWeek(SUN)).toBe(0);
    expect(dayOfWeek(SAT)).toBe(6);
    expect(weekStart(THU)).toBe(SUN);
    expect(weekStart(SUN)).toBe(SUN);
  });

  it("uses Cairo time for 'today'", () => {
    // 22:30 UTC on the 3rd is 00:30 on the 4th in Cairo (UTC+2).
    expect(cairoDate(new Date("2026-12-03T22:30:00Z"))).toBe("2026-12-04");
  });

  it("default start date is the next Sunday (today if Sunday)", () => {
    expect(nextSunday(SUN)).toBe(SUN);
    expect(nextSunday(MON)).toBe(addDays(SUN, 7));
    expect(nextSunday(SAT)).toBe(addDays(SUN, 7));
  });
});

describe("program week", () => {
  it("is 0 before the start date and 1 in the first 7 days", () => {
    expect(programWeek(SUN, addDays(SUN, -1))).toBe(0);
    expect(programWeek(SUN, SUN)).toBe(1);
    expect(programWeek(SUN, SAT)).toBe(1);
    expect(programWeek(SUN, addDays(SUN, 7))).toBe(2);
    expect(programWeek(SUN, addDays(SUN, 48))).toBe(7);
    expect(programWeek(null, SUN)).toBe(0);
  });

  it("works across month and year boundaries", () => {
    expect(programWeek("2026-12-27", "2027-01-03")).toBe(2);
  });

  it("deloads in week 7 and every 7th week after", () => {
    expect([1, 6, 7, 8, 13, 14, 21, 0].map(isDeloadWeek)).toEqual([false, false, true, false, false, true, true, false]);
  });
});

describe("schedule", () => {
  it("maps weekdays to sessions", () => {
    expect([SUN, MON, TUE, WED, THU, FRI, SAT].map(plannedFor)).toEqual(["s1", "s2", "s3", "s4", "rest", "optional", "optional"]);
  });

  it("finds sessions missed earlier this week", () => {
    const done: DoneSession[] = [{ session_key: "s1", date: SUN }];
    expect(missedSessions(TUE, done, SUN)).toEqual(["s2"]);
    expect(missedSessions(FRI, done, SUN)).toEqual(["s2", "s3", "s4"]);
  });

  it("a session made up later in the week is no longer missed", () => {
    const done: DoneSession[] = [
      { session_key: "s1", date: SUN },
      { session_key: "s2", date: TUE }, // Monday's session done on Tuesday
      { session_key: "s3", date: WED }, // Tuesday's session done on Wednesday
    ];
    expect(missedSessions(THU, done, SUN)).toEqual(["s4"]);
  });

  it("ignores days before the program start", () => {
    expect(missedSessions(THU, [], THU)).toEqual([]);
    expect(missedSessions(THU, [], WED)).toEqual(["s4"]);
    expect(missedSessions(FRI, [], TUE)).toEqual(["s3", "s4"]);
  });

  it("does not count today or last week as missed", () => {
    expect(missedSessions(SUN, [], addDays(SUN, -14))).toEqual([]);
  });

  it("today plan: scheduled session first, then make-ups on rest days", () => {
    expect(todayPlan(MON, [{ session_key: "s1", date: SUN }], SUN)).toMatchObject({ suggestion: "s2", isMakeUp: false, missed: [] });
    const firstThree: DoneSession[] = [
      { session_key: "s1", date: SUN },
      { session_key: "s2", date: MON },
      { session_key: "s3", date: TUE },
    ];
    // Thursday is the rest day: offer Wednesday's missed session as a make-up
    expect(todayPlan(THU, firstThree, SUN)).toMatchObject({ suggestion: "s4", isMakeUp: true, missed: ["s4"] });
    expect(todayPlan(THU, [...firstThree, { session_key: "s4", date: WED }], SUN)).toMatchObject({ suggestion: null });
    // A training day with an earlier miss: today's session first, the miss listed separately
    expect(todayPlan(TUE, [{ session_key: "s1", date: SUN }], SUN)).toMatchObject({ suggestion: "s3", isMakeUp: false, missed: ["s2"] });
    // Scheduled day but already done today
    expect(todayPlan(SUN, [{ session_key: "s1", date: SUN }], SUN)).toMatchObject({ plannedDone: true, suggestion: null });
    // Before the program starts nothing is suggested
    expect(todayPlan(MON, [], addDays(SUN, 7))).toMatchObject({ suggestion: null });
  });

  it("week strip states", () => {
    const done: DoneSession[] = [{ session_key: "s1", date: SUN }];
    const strip = weekStrip(WED, done, SUN, new Set());
    expect(strip.map((d) => d.state)).toEqual(["done", "missed", "missed", "planned", "rest", "optional", "optional"]);
    expect(strip[3]!.isToday).toBe(true);
    const later = weekStrip(SAT, done, SUN, new Set([FRI]));
    expect(later[5]!.state).toBe("optional-done");
  });

  it("weekly progress counts distinct sessions, capped at 4", () => {
    const done: DoneSession[] = [
      { session_key: "s1", date: SUN },
      { session_key: "s1", date: MON },
      { session_key: "s3", date: WED },
      { session_key: "s3", date: addDays(SUN, -3) }, // last week
    ];
    expect(weeklyProgress(THU, done)).toEqual({ done: 2, target: 4 });
  });

  it("weekly history from the start week", () => {
    const start = addDays(SUN, -14);
    const done: DoneSession[] = [
      { session_key: "s1", date: start },
      { session_key: "s2", date: addDays(start, 1) },
      { session_key: "s1", date: SUN },
    ];
    expect(weeklyHistory(MON, done, start)).toEqual([
      { weekStart: start, count: 2 },
      { weekStart: addDays(SUN, -7), count: 0 },
      { weekStart: SUN, count: 1 },
    ]);
  });
});
