import { daysBetween, type DateStr } from "./dates";

export interface Point {
  date: DateStr;
  value: number;
}

/** Trailing moving average over the previous `days` calendar days (inclusive). */
export function movingAverage(points: Point[], days = 7): Point[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const win = sorted.filter((q) => {
      const d = daysBetween(q.date, p.date);
      return d >= 0 && d < days;
    });
    const avg = win.reduce((a, q) => a + q.value, 0) / win.length;
    return { date: p.date, value: Math.round(avg * 10) / 10 };
  });
}

/** Least-squares line over the points; returns the fitted value at each date and kg/week slope. */
export function linearTrend(points: Point[]): { fitted: Point[]; perWeek: number } | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const x0 = sorted[0]!.date;
  const xs = sorted.map((p) => daysBetween(x0, p.date));
  const ys = sorted.map((p) => p.value);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  const icpt = my - slope * mx;
  return {
    fitted: sorted.map((p, i) => ({ date: p.date, value: Math.round((icpt + slope * xs[i]!) * 10) / 10 })),
    perWeek: Math.round(slope * 7 * 100) / 100,
  };
}
