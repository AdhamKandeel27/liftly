"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DELOAD_TEXT, OPTIONAL_ACTIVITY, SESSIONS, SESSION_KEYS, TARGET_MINUTES, type SessionKey } from "@/data/program";
import { IconChevron, IconFlame } from "@/components/icons";
import { Card, Sheet, TabShell, Toggle } from "@/components/shell";
import { Stepper } from "@/components/stepper";
import { Ring, WeekStripView } from "@/components/today-widgets";
import { haptic, useLive, useToday } from "@/lib/client/hooks";
import { q, save } from "@/lib/client/store";
import { activeSession, startWorkout, uuid } from "@/lib/client/workout-actions";
import { daysBetween, formatDate, formatDuration, isDeloadWeek, programWeek, weekStart, addDays } from "@/lib/dates";
import { formatKm, isEmptyRun, isTimerRunning, runKm, runLabel, totalLaps } from "@/lib/run";
import { scheduledDow, todayPlan, weekStrip, weeklyProgress } from "@/lib/schedule";
import type { DailyHabit } from "@/lib/types";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function TodayPage() {
  const router = useRouter();
  const today = useToday();
  const settings = useLive(() => q.settings());
  const finished = useLive(() => q.finishedSessions());
  const active = useLive(() => activeSession());
  const habits = useLive(() => q.all("daily_habits"));
  const runs = useLive(() => q.runs());
  const [picker, setPicker] = useState(false);
  const [starting, setStarting] = useState(false);
  // Load the run screen ahead of time so "Log a run" opens instantly.
  useEffect(() => {
    router.prefetch("/run");
  }, [router]);

  if (!settings || !finished || !habits || !runs) return <TabShell title="Today">{null}</TabShell>;

  // Until a start date is chosen (onboarding), nothing counts as missed.
  const start = settings.start_date ?? today;
  const week = programWeek(start, today);
  const done = finished.map((s) => ({ session_key: s.session_key, date: s.date }));
  const plan = todayPlan(today, done, start);
  const ws = weekStart(today);
  const activityDates = new Set(habits.filter((h) => h.activity_done && daysBetween(ws, h.date) >= 0).map((h) => h.date));
  const strip = weekStrip(today, done, start, activityDates);
  const progress = weeklyProgress(today, done);
  const todayHabit: Omit<DailyHabit, "updated_at"> = habits.find((h) => h.id === today) ?? {
    id: today,
    date: today,
    protein: false,
    steps: false,
    sleep: false,
    activity_done: false,
    activity_minutes: null,
    deleted: false,
  };
  const setHabit = (patch: Partial<DailyHabit>) => {
    haptic(10);
    void save("daily_habits", { ...todayHabit, ...patch });
  };

  // Empty runs (just opened, nothing logged) are not worth listing.
  const todayRuns = runs.filter((r) => r.date === today && !isEmptyRun(r));
  // Go straight to the run screen; it creates the run there, so nothing flashes here first.
  const newRun = () => {
    haptic(20);
    router.push(`/run?id=${uuid()}&new=1`);
  };

  const go = async (key: SessionKey) => {
    if (starting) return;
    setStarting(true);
    haptic(20);
    const id = await startWorkout(key);
    router.push(`/workout?id=${id}`);
  };

  const beforeStart = !!start && daysBetween(start, today) < 0;
  const otherMissed = plan.missed.filter((k) => k !== plan.suggestion);

  return (
    <TabShell title="Today">
      <p className="-mt-1 mb-4 text-sm text-muted">
        {formatDate(today, { weekday: "long", day: "numeric", month: "long" })}
        {week > 0 && <> · Week {week}</>}
      </p>

      {isDeloadWeek(week) && (
        <div className="mb-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-text" role="status">
          {DELOAD_TEXT}
        </div>
      )}

      <div className="space-y-4">
        {/* Main card */}
        {active ? (
          <Card className="animate-rise border-accent/40">
            <p className="label">In progress</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight">{SESSIONS[active.session_key].focus}</h2>
            <p className="mt-1 text-sm text-muted">{SESSIONS[active.session_key].name}</p>
            <Link href={`/workout?id=${active.id}`} className="btn-primary mt-5 w-full">
              Resume workout
            </Link>
          </Card>
        ) : beforeStart ? (
          <Card className="animate-rise">
            <p className="label">Program starts</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight">{formatDate(start!, { weekday: "long", day: "numeric", month: "short" })}</h2>
            <p className="mt-1 text-sm text-muted">In {daysBetween(today, start!)} days. You can still train today.</p>
            <button type="button" className="btn-ghost mt-5 w-full" onClick={() => setPicker(true)}>
              Pick a session
            </button>
          </Card>
        ) : plan.suggestion ? (
          <Card className="animate-rise">
            {plan.isMakeUp ? (
              <>
                <p className="label text-accent-text">Missed on {DAY_NAMES[scheduledDow(plan.suggestion)]}</p>
                <p className="mt-1 text-sm text-muted">Do it today. Never miss twice.</p>
              </>
            ) : (
              <p className="label">Today&apos;s session</p>
            )}
            <h2 className="mt-2 text-4xl font-semibold tracking-tight">{SESSIONS[plan.suggestion].focus}</h2>
            <p className="mt-1 text-sm text-muted">
              {SESSIONS[plan.suggestion].name} · {SESSIONS[plan.suggestion].exercises.filter((e) => !e.optional).length} exercises · {TARGET_MINUTES.soft}-{TARGET_MINUTES.hard} min
            </p>
            <button type="button" className="btn-primary mt-6 w-full text-lg" onClick={() => void go(plan.suggestion!)} disabled={starting}>
              Start workout
            </button>
          </Card>
        ) : plan.plannedDone ? (
          <Card className="animate-rise">
            <div className="flex items-center gap-3">
              <span className="text-accent">
                <IconFlame size={28} />
              </span>
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">Done for today</h2>
                <p className="text-sm text-muted">You showed up. That&apos;s the whole game.</p>
              </div>
            </div>
          </Card>
        ) : plan.planned === "optional" ? (
          <Card className="animate-rise">
            <p className="label">Rest day · optional</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight">{OPTIONAL_ACTIVITY.label}</h2>
            <p className="mt-1 text-sm text-muted">
              {OPTIONAL_ACTIVITY.examples}, {OPTIONAL_ACTIVITY.minMinutes}-{OPTIONAL_ACTIVITY.maxMinutes} min.
            </p>
            <div className="mt-4">
              <Toggle label="Did an activity" checked={todayHabit.activity_done} onChange={(v) => setHabit({ activity_done: v, activity_minutes: v ? (todayHabit.activity_minutes ?? 45) : todayHabit.activity_minutes })} />
              {todayHabit.activity_done && (
                <div className="mt-3">
                  <Stepper label="Activity minutes" caption="Duration" unit="min" value={todayHabit.activity_minutes} onChange={(v) => setHabit({ activity_minutes: v })} step={5} />
                </div>
              )}
            </div>
          </Card>
        ) : (
          <Card className="animate-rise">
            <p className="label">Rest day</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight">Recover</h2>
            <p className="mt-1 text-sm text-muted">Walk, eat your protein, sleep well. Recovery is part of the plan.</p>
          </Card>
        )}

        {!active && otherMissed.length > 0 && (
          <Card className="border-dashed">
            <p className="text-[15px] font-medium">Missed a session?</p>
            <p className="text-sm text-muted">Never miss twice. Swap one in today.</p>
            <div className="mt-3 space-y-2">
              {otherMissed.map((k) => (
                <button key={k} type="button" className="btn-ghost w-full justify-between" onClick={() => void go(k)} disabled={starting}>
                  <span>
                    {SESSIONS[k].focus} <span className="text-muted">· {DAY_NAMES[scheduledDow(k)]}</span>
                  </span>
                  <IconChevron size={18} />
                </button>
              ))}
            </div>
          </Card>
        )}

        {/* Week */}
        <Card>
          <div className="mb-3 flex items-center gap-4">
            <div className="relative">
              <Ring value={progress.done} total={progress.target} label={`${progress.done} of ${progress.target} sessions this week`} />
              <span className="num absolute inset-0 flex items-center justify-center text-lg font-semibold">
                {progress.done}/{progress.target}
              </span>
            </div>
            <div>
              <p className="font-medium">This week</p>
              <p className="text-sm text-muted">
                {progress.done >= progress.target ? "All four done. Outstanding." : `${progress.target - progress.done} to go by Saturday`}
              </p>
            </div>
          </div>
          <WeekStripView days={strip} />
        </Card>

        {/* Runs and walks */}
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">Run or walk</p>
              <p className="text-sm text-muted">Count laps on the track.</p>
            </div>
            <button type="button" className="btn-ghost shrink-0" onClick={newRun}>
              Log a run
            </button>
          </div>
          {todayRuns.length > 0 && (
            <ul className="mt-3 space-y-2">
              {todayRuns.map((r) => (
                <li key={r.id}>
                  <Link href={`/run?id=${r.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2">
                    <span className="num">
                      <span className="font-semibold">{formatKm(runKm(r))} km</span>
                      <span className="text-sm text-muted">
                        {" "}
                        · {runLabel(r)} · {totalLaps(r)} laps
                        {isTimerRunning(r) ? " · timer running" : r.duration_seconds ? ` · ${formatDuration(r.duration_seconds)}` : ""}
                      </span>
                    </span>
                    <IconChevron size={18} className="shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Steps */}
        <Card>
          <Stepper label="Steps today" caption="Steps today" value={todayHabit.steps_count ?? null} step={500} max={100000} onChange={(v) => setHabit({ steps_count: v })} />
        </Card>

        {/* Habits */}
        <Card className="py-2">
          <Toggle label="Protein target" checked={todayHabit.protein} onChange={(v) => setHabit({ protein: v })} />
          <Toggle label="Steps target" checked={todayHabit.steps} onChange={(v) => setHabit({ steps: v })} />
          <Toggle label="7+ hours sleep" checked={todayHabit.sleep} onChange={(v) => setHabit({ sleep: v })} />
        </Card>

        {!active && (
          <button type="button" className="btn-ghost w-full text-muted" onClick={() => setPicker(true)}>
            Pick a different session
          </button>
        )}
        {week > 0 && <p className="pb-2 text-center text-xs text-muted">Week ends {formatDate(addDays(ws, 6))}</p>}
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title="Start a session">
        <ul className="space-y-2">
          {SESSION_KEYS.map((k) => (
            <li key={k}>
              <button type="button" className="btn-ghost min-h-16 w-full justify-between" onClick={() => void go(k)} disabled={starting}>
                <span className="text-left">
                  <span className="block">{SESSIONS[k].focus}</span>
                  <span className="block text-xs font-normal text-muted">
                    {SESSIONS[k].name} · {DAY_NAMES[scheduledDow(k)]}
                  </span>
                </span>
                <IconChevron size={18} />
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </TabShell>
  );
}
