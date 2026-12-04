"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { EXERCISES, SESSIONS_PER_WEEK } from "@/data/program";
import { IconCheck } from "@/components/icons";
import { Card, TabShell } from "@/components/shell";
import { Stepper } from "@/components/stepper";
import { haptic, useLive, useToday } from "@/lib/client/hooks";
import { q, save } from "@/lib/client/store";
import { addDays, daysBetween, formatDate } from "@/lib/dates";
import { estimate1RM } from "@/lib/progression";
import { weeklyHistory } from "@/lib/schedule";
import { linearTrend, movingAverage } from "@/lib/stats";

const ExerciseChart = dynamic(() => import("@/components/charts").then((m) => m.ExerciseChart), { ssr: false });
const WeightChart = dynamic(() => import("@/components/charts").then((m) => m.WeightChart), { ssr: false });
const WeeklyBars = dynamic(() => import("@/components/charts").then((m) => m.WeeklyBars), { ssr: false });

const PULLUP_STEPS = [
  { id: "pulldown", label: "Lat pulldown at 70-80% of body weight" },
  { id: "hang", label: "40 s dead hang" },
  { id: "negatives", label: "Pull-up negatives (slow 3-5 s lowering)" },
  { id: "pullup", label: "First full pull-up" },
];
const HANG_IDS = ["dead-hang", "s4-dead-hang"];
const PULLDOWN_IDS = ["lat-pulldown", "close-grip-pulldown"];

export default function ProgressPage() {
  const today = useToday();
  const data = useLive(async () => ({
    sets: (await q.all("set_logs")).filter((s) => s.done),
    sessions: await q.finishedSessions(),
    metrics: (await q.all("body_metrics")).sort((a, b) => a.date.localeCompare(b.date)),
    settings: await q.settings(),
  }));
  const [exId, setExId] = useState("incline-machine-press");
  const [metric, setMetric] = useState<"top" | "e1rm">("top");
  const [range, setRange] = useState<30 | 90 | 365>(90);
  const [bw, setBw] = useState<number | null>(null);
  const [waist, setWaist] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const latest = data?.metrics.filter((m) => m.weight !== null).at(-1);
  const todayEntry = data?.metrics.find((m) => m.date === today);
  useEffect(() => {
    if (!data) return;
    setBw((v) => v ?? todayEntry?.weight ?? latest?.weight ?? data.settings.body_weight);
    setWaist((v) => v ?? todayEntry?.waist ?? data.metrics.filter((m) => m.waist !== null).at(-1)?.waist ?? null);
  }, [data, latest, todayEntry]);

  if (!data) return <TabShell title="Progress">{null}</TabShell>;
  const sets = data.sets; // every completed set, including an in-progress workout

  /* exercise chart */
  const weighted = Object.values(EXERCISES).filter((e) => e.type !== "bodyweight");
  const withData = weighted.filter((e) => sets.some((s) => s.exercise_id === e.id && (s.weight ?? 0) > 0));
  const exSets = sets.filter((s) => s.exercise_id === exId && !s.variant && (s.weight ?? 0) > 0);
  const byDate = new Map<string, number>();
  for (const s of exSets) {
    const v = metric === "top" ? (s.weight ?? 0) : estimate1RM(s.weight ?? 0, s.reps ?? 0);
    byDate.set(s.date, Math.max(byDate.get(s.date) ?? 0, v));
  }
  const exSeries = [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));

  /* body weight */
  const since = addDays(today, -range);
  const weights = data.metrics.filter((m) => m.weight !== null).map((m) => ({ date: m.date, value: m.weight! }));
  const ma = new Map(movingAverage(weights).map((p) => [p.date, p.value]));
  const inRange = weights.filter((p) => p.date >= since);
  const trend = linearTrend(inRange);
  const trendMap = new Map(trend?.fitted.map((p) => [p.date, p.value]));
  const weightRows = inRange.map((p) => ({ date: p.date, weight: p.value, avg: ma.get(p.date), trend: trendMap.get(p.date) }));
  const currentBw = latest?.weight ?? data.settings.body_weight;

  const saveMetric = async () => {
    haptic(20);
    await save("body_metrics", { id: today, date: today, weight: bw, waist, deleted: false });
  };

  /* first pull-up */
  const bestHang = Math.max(0, ...sets.filter((s) => HANG_IDS.includes(s.exercise_id)).map((s) => s.seconds ?? 0));
  const pdSets = sets.filter((s) => PULLDOWN_IDS.includes(s.exercise_id) && !s.variant).sort((a, b) => b.date.localeCompare(a.date));
  const lastPdDate = pdSets[0]?.date;
  const pulldown = lastPdDate ? Math.max(...pdSets.filter((s) => s.date === lastPdDate).map((s) => s.weight ?? 0)) : 0;
  const pct = currentBw ? Math.round((pulldown / currentBw) * 100) : 0;
  const auto: Record<string, boolean> = { pulldown: pct >= 70, hang: bestHang >= 40 };
  const milestones = data.settings.milestones ?? {};
  const toggleMilestone = (id: string) => void save("user_settings", { ...data.settings, milestones: { ...milestones, [id]: !milestones[id] } });

  /* consistency */
  const weeks = weeklyHistory(
    today,
    data.sessions.map((s) => ({ session_key: s.session_key, date: s.date })),
    data.settings.start_date,
    16,
  );
  const fullWeeks = weeks.filter((w) => w.count >= SESSIONS_PER_WEEK).length;

  return (
    <TabShell title="Progress">
      <div className="space-y-4">
        {/* Body weight */}
        <Card>
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Body weight</h2>
            {trend && (
              <span className="num text-xs text-muted">
                {trend.perWeek > 0 ? "+" : ""}
                {trend.perWeek} kg/week
              </span>
            )}
          </div>
          <p className="num mt-1 text-4xl font-semibold">
            {ma.get(latest?.date ?? "") ?? currentBw}
            <span className="ml-1 text-base font-normal text-muted">kg avg</span>
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
            <Stepper label="Body weight today" caption="Weight" unit="kg" value={bw} onChange={setBw} step={0.1} decimal />
            <Stepper label="Waist today, optional" caption="Waist (optional)" unit="cm" value={waist} onChange={setWaist} step={0.5} decimal />
          </div>
          <button type="button" className="btn-ghost mt-2 w-full" onClick={() => void saveMetric()}>
            {todayEntry ? "Update today" : "Log today"}
          </button>
          <div className="mt-4 flex gap-1" role="group" aria-label="Range">
            {([30, 90, 365] as const).map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} className={`min-h-10 flex-1 rounded-xl text-sm ${range === r ? "bg-surface-2 font-semibold" : "text-muted"}`}>
                {r === 365 ? "1y" : `${r}d`}
              </button>
            ))}
          </div>
          {weightRows.length >= 2 ? (
            <div className="mt-2">
              <WeightChart data={weightRows} />
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted">Log a few days to see your trend.</p>
          )}
          {weightRows.length > 0 && (
            <>
              <button type="button" className="mt-2 min-h-12 text-sm text-accent-text" onClick={() => setShowTable(!showTable)} aria-expanded={showTable}>
                {showTable ? "Hide entries" : "Show entries"}
              </button>
              {showTable && (
                <table className="num w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="py-1 font-medium">Date</th>
                      <th className="font-medium">Weight</th>
                      <th className="font-medium">7-day avg</th>
                      <th className="font-medium">Waist</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.metrics].reverse().filter((m) => m.date >= since).map((m) => (
                      <tr key={m.id} className="border-t border-line">
                        <td className="py-2">{formatDate(m.date, { day: "numeric", month: "short" })}</td>
                        <td>{m.weight ?? "–"}</td>
                        <td>{ma.get(m.date) ?? "–"}</td>
                        <td>{m.waist ?? "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </Card>

        {/* Exercise progress */}
        <Card>
          <h2 className="font-semibold">Strength</h2>
          <label className="mt-3 block">
            <span className="sr-only">Exercise</span>
            <select value={exId} onChange={(e) => setExId(e.target.value)} className="field w-full text-base">
              {(withData.length ? withData : weighted).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-2 flex gap-1" role="group" aria-label="Metric">
            {(
              [
                ["top", "Top set"],
                ["e1rm", "Est. 1RM"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)} className={`min-h-10 flex-1 rounded-xl text-sm ${metric === k ? "bg-surface-2 font-semibold" : "text-muted"}`}>
                {l}
              </button>
            ))}
          </div>
          {exSeries.length >= 1 ? (
            <>
              <p className="num mt-3 text-sm text-muted">
                Best: <span className="font-semibold text-text">{Math.max(...exSeries.map((p) => p.value))} kg</span> · {exSeries.length} sessions
              </p>
              <ExerciseChart data={exSeries} unit="kg" />
            </>
          ) : (
            <p className="py-8 text-center text-sm text-muted">No sets logged for this exercise yet.</p>
          )}
        </Card>

        {/* First pull-up */}
        <Card>
          <h2 className="font-semibold">First pull-up</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="label">Best dead hang</p>
              <p className="num mt-1 text-3xl font-semibold">
                {bestHang}
                <span className="text-base font-normal text-muted"> s</span>
              </p>
              <p className="text-xs text-muted">target 40 s</p>
            </div>
            <div>
              <p className="label">Pulldown / BW</p>
              <p className="num mt-1 text-3xl font-semibold">
                {pct}
                <span className="text-base font-normal text-muted">%</span>
              </p>
              <p className="num text-xs text-muted">
                {pulldown} kg of {currentBw} kg · target 70-80%
              </p>
            </div>
          </div>
          <div className="relative mt-3 h-2 rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (pct / 80) * 100)}%` }} />
            <span className="absolute -top-1 h-4 w-0.5 bg-muted" style={{ left: `${(70 / 80) * 100}%` }} />
          </div>
          <ul className="mt-4">
            {PULLUP_STEPS.map((s) => {
              const on = auto[s.id] || !!milestones[s.id];
              const locked = auto[s.id] === true;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={locked}
                    onClick={() => toggleMilestone(s.id)}
                    className="flex min-h-12 w-full items-center gap-3 text-left disabled:opacity-100"
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${on ? "bg-accent text-accent-ink" : "border-2 border-line"}`}>{on && <IconCheck size={16} />}</span>
                    <span className={on ? "text-muted" : ""}>{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* Consistency */}
        <Card>
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Consistency</h2>
            <span className="text-xs text-muted">
              {fullWeeks} of {weeks.length} weeks at {SESSIONS_PER_WEEK}/{SESSIONS_PER_WEEK}
            </span>
          </div>
          <div className="mt-3">
            <WeeklyBars data={weeks} target={SESSIONS_PER_WEEK} />
          </div>
          {data.settings.start_date && daysBetween(data.settings.start_date, today) < 0 && <p className="text-center text-xs text-muted">Program hasn&apos;t started yet.</p>}
        </Card>
      </div>
    </TabShell>
  );
}
