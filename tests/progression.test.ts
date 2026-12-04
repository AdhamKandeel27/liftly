import { describe, expect, it } from "vitest";
import { SESSIONS, type Exercise } from "@/data/program";
import { defaultSetCount, estimate1RM, incrementFor, setsForWeek, suggestProgression, type LoggedSet } from "@/lib/progression";

const set = (weight: number | null, reps: number | null, done = true, seconds: number | null = null): LoggedSet => ({ weight, reps, seconds, done });

const byId = (id: string): Exercise => {
  for (const s of Object.values(SESSIONS)) for (const e of s.exercises) if (e.id === id) return e;
  throw new Error(id);
};

const machine = byId("incline-machine-press"); // 3 x 6-10, machine
const dumbbell = byId("lateral-raise"); // 3 x 12-20, dumbbell
const cable = byId("triceps-pushdown"); // 3 x 10-15, cable
const dips = byId("dips"); // bodyweight 3 x 5-8
const pushups = byId("pushup-finisher"); // bodyweight, to 2 short of failure
const hang = byId("dead-hang"); // timed 20-40 s

describe("increments", () => {
  it("defaults: 5 kg machines, 2.5 kg dumbbells and cables", () => {
    expect(incrementFor(machine)).toBe(5);
    expect(incrementFor(dumbbell)).toBe(2.5);
    expect(incrementFor(cable)).toBe(2.5);
  });
  it("settings override the type default, exercise override wins over both", () => {
    expect(incrementFor(dumbbell, { dumbbell: 1 })).toBe(1);
    expect(incrementFor({ ...dumbbell, increment: 2 }, { dumbbell: 1 })).toBe(2);
  });
});

describe("weighted progression", () => {
  it("first time with no data", () => {
    expect(suggestProgression(machine, []).kind).toBe("first-time");
  });

  it("adds the increment when every set hit the top of the range", () => {
    const s = suggestProgression(machine, [set(40, 10), set(40, 10), set(40, 10)]);
    expect(s).toMatchObject({ kind: "increase", weight: 45 });
    const d = suggestProgression(dumbbell, [set(8, 20), set(8, 20), set(8, 21)]);
    expect(d).toMatchObject({ kind: "increase", weight: 10.5 });
  });

  it("holds the weight when any set fell short", () => {
    const s = suggestProgression(machine, [set(40, 10), set(40, 10), set(40, 9)]);
    expect(s).toMatchObject({ kind: "hold", weight: 40 });
  });

  it("holds when fewer than the planned sets were done", () => {
    const s = suggestProgression(machine, [set(40, 10), set(40, 10), set(40, 10, false)]);
    expect(s.kind).toBe("hold");
  });

  it("ignores sets that were not marked done", () => {
    const s = suggestProgression(cable, [set(30, 15), set(30, 15), set(30, 15), set(50, 3, false)]);
    expect(s).toMatchObject({ kind: "increase", weight: 32.5 });
  });

  it("uses the planned sets for the program week (hack squat 4 sets from week 3)", () => {
    const hack = byId("hack-squat");
    const three = [set(60, 12), set(60, 12), set(60, 12)];
    expect(suggestProgression(hack, three, { week: 2 }).kind).toBe("increase");
    expect(suggestProgression(hack, three, { week: 3 }).kind).toBe("hold");
  });
});

describe("bodyweight progression", () => {
  it("suggests adding reps until the top of the range", () => {
    expect(suggestProgression(dips, [set(null, 8), set(null, 7), set(null, 6)]).kind).toBe("add-reps");
  });
  it("shows the harder variation once all sets are at the top", () => {
    const s = suggestProgression(dips, [set(null, 8), set(null, 8), set(null, 8)]);
    expect(s.kind).toBe("harder-variation");
    expect(s.text).toContain(dips.harderVariation!);
  });
  it("to-failure sets suggest beating total reps", () => {
    const s = suggestProgression(pushups, [set(null, 12), set(null, 10)]);
    expect(s.kind).toBe("add-reps");
    expect(s.text).toContain("22");
  });
});

describe("timed progression", () => {
  it("adds seconds below the top of the range", () => {
    const s = suggestProgression(hang, [set(null, null, true, 25), set(null, null, true, 20)]);
    expect(s.kind).toBe("add-seconds");
    expect(s.text).toContain("25");
  });
  it("harder variation once both sets reach 40 s", () => {
    expect(suggestProgression(hang, [set(null, null, true, 40), set(null, null, true, 45)]).kind).toBe("harder-variation");
  });
});

describe("set counts", () => {
  it("weekly set changes", () => {
    const legPress = byId("leg-press");
    expect(setsForWeek(legPress, 1)).toBe(2);
    expect(setsForWeek(legPress, 2)).toBe(2);
    expect(setsForWeek(legPress, 3)).toBe(3);
    expect(setsForWeek(legPress, 10)).toBe(3);
  });
  it("deload week shows about two thirds of the sets", () => {
    expect(defaultSetCount(machine, 6)).toBe(3);
    expect(defaultSetCount(machine, 7)).toBe(2);
    expect(defaultSetCount(byId("hack-squat"), 14)).toBe(3);
    expect(defaultSetCount(byId("pec-deck"), 21)).toBe(1);
  });
});

describe("estimate1RM", () => {
  it("Epley", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBeCloseTo(133.3, 1);
    expect(estimate1RM(0, 10)).toBe(0);
  });
});
