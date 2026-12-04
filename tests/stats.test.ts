import { describe, expect, it } from "vitest";
import { linearTrend, movingAverage } from "@/lib/stats";

describe("stats", () => {
  it("7-day moving average uses calendar days, not entries", () => {
    const ma = movingAverage([
      { date: "2026-12-01", value: 100 },
      { date: "2026-12-02", value: 102 },
      { date: "2026-12-09", value: 98 }, // 8 days after the first: window excludes 12-01
    ]);
    expect(ma.map((p) => p.value)).toEqual([100, 101, 98]);
  });

  it("linear trend slope per week", () => {
    const t = linearTrend([
      { date: "2026-12-01", value: 105 },
      { date: "2026-12-08", value: 104.5 },
      { date: "2026-12-15", value: 104 },
    ])!;
    expect(t.perWeek).toBeCloseTo(-0.5);
    expect(t.fitted[1]!.value).toBeCloseTo(104.5);
    expect(linearTrend([{ date: "2026-12-01", value: 1 }])).toBeNull();
  });
});
