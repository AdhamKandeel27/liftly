import { describe, expect, it } from "vitest";
import {
  addLap,
  isEmptyRun,
  lapCount,
  lapSplits,
  pacePerKm,
  resetTimer,
  runElapsed,
  runKm,
  runLabel,
  setLapCount,
  startTimer,
  stopTimer,
  timedLapKinds,
  totalLaps,
} from "@/lib/run";
import type { LapKind } from "@/lib/types";

const T0 = Date.parse("2026-12-07T06:00:00Z");
const base = {
  laps: 0,
  walk_laps: 0 as number | null | undefined,
  lap_times: [] as number[],
  lap_kinds: [] as LapKind[] | null | undefined,
  timer_started_at: null as string | null,
  duration_seconds: null as number | null,
};

describe("distance", () => {
  it("adds running and walking laps in the same session", () => {
    const r = { laps: 3, walk_laps: 2, lap_m: 440 };
    expect(runKm(r)).toBeCloseTo(2.2);
    expect(runKm(r, "run")).toBeCloseTo(1.32);
    expect(runKm(r, "walk")).toBeCloseTo(0.88);
    expect(totalLaps(r)).toBe(5);
  });
  it("treats a missing walking count (older rows) as zero", () => {
    expect(runKm({ laps: 10, lap_m: 400 })).toBe(4);
    expect(lapCount({ laps: 10 }, "walk")).toBe(0);
  });
});

describe("label", () => {
  it("names the session by what was logged", () => {
    expect(runLabel({ kind: "run", laps: 2, walk_laps: 0 })).toBe("Run");
    expect(runLabel({ kind: "run", laps: 0, walk_laps: 2 })).toBe("Walk");
    expect(runLabel({ kind: "walk", laps: 1, walk_laps: 1 })).toBe("Run + walk");
    expect(runLabel({ kind: "walk", laps: 0, walk_laps: 0 })).toBe("Walk");
  });
});

describe("pace", () => {
  it("formats minutes per km", () => {
    expect(pacePerKm(600, 2)).toBe("5:00");
    expect(pacePerKm(365, 1)).toBe("6:05");
  });
  it("is null without time or distance", () => {
    expect(pacePerKm(0, 2)).toBeNull();
    expect(pacePerKm(600, 0)).toBeNull();
  });
});

describe("lap timer", () => {
  it("records run and walk laps separately with their splits", () => {
    let r = { ...base, ...startTimer(base, T0) };
    expect(runElapsed(r, T0 + 90_000)).toBe(90);

    r = { ...r, ...addLap(r, "run", T0 + 120_000) };
    r = { ...r, ...addLap(r, "walk", T0 + 300_000) };
    r = { ...r, ...addLap(r, "run", T0 + 420_000) };
    expect(r.laps).toBe(2);
    expect(r.walk_laps).toBe(1);
    expect(r.lap_times).toEqual([120, 300, 420]);
    expect(r.lap_kinds).toEqual(["run", "walk", "run"]);
    expect(lapSplits(r.lap_times)).toEqual([120, 180, 120]);

    r = { ...r, ...stopTimer(r, T0 + 450_000) };
    expect(r.timer_started_at).toBeNull();
    expect(r.duration_seconds).toBe(450);
    expect(runElapsed(r, T0 + 999_000)).toBe(450);
  });

  it("resumes on top of banked time", () => {
    let r = { ...base, duration_seconds: 300 as number | null };
    r = { ...r, ...startTimer(r, T0) };
    expect(runElapsed(r, T0 + 60_000)).toBe(360);
  });

  it("adds a lap without a split when the timer is off", () => {
    expect(addLap({ ...base, laps: 3 }, "run")).toEqual({ laps: 4 });
    expect(addLap({ ...base, walk_laps: undefined }, "walk")).toEqual({ walk_laps: 1 });
  });

  it("reads timed laps from before kinds existed as running laps", () => {
    expect(timedLapKinds({ lap_times: [100, 200], lap_kinds: undefined })).toEqual(["run", "run"]);
  });

  it("reset clears time but keeps laps", () => {
    const changes = resetTimer();
    expect(changes).toEqual({ timer_started_at: null, duration_seconds: null, lap_times: [], lap_kinds: [] });
  });
});

describe("setting a lap count by hand", () => {
  const timed = { ...base, laps: 2, walk_laps: 1, lap_times: [120, 300, 420], lap_kinds: ["run", "walk", "run"] as LapKind[] };

  it("changes only that kind", () => {
    expect(setLapCount(timed, "walk", 4)).toEqual({ walk_laps: 4 });
  });

  it("drops the latest timed laps of that kind when lowered below them", () => {
    expect(setLapCount(timed, "run", 1)).toEqual({ laps: 1, lap_times: [120, 300], lap_kinds: ["run", "walk"] });
    expect(setLapCount(timed, "walk", 0)).toEqual({ walk_laps: 0, lap_times: [120, 420], lap_kinds: ["run", "run"] });
  });
});

describe("empty runs", () => {
  it("are those with no laps of either kind and no time", () => {
    expect(isEmptyRun(base)).toBe(true);
    expect(isEmptyRun({ ...base, laps: 1 })).toBe(false);
    expect(isEmptyRun({ ...base, walk_laps: 1 })).toBe(false);
    expect(isEmptyRun({ ...base, duration_seconds: 60 })).toBe(false);
    expect(isEmptyRun({ ...base, timer_started_at: new Date(T0).toISOString() })).toBe(false);
  });
});
