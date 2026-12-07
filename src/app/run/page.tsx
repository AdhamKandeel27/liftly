"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { IconBack, IconPause, IconPlay, IconTrash } from "@/components/icons";
import { Card, SyncIndicator, useAppBoot } from "@/components/shell";
import { Stepper } from "@/components/stepper";
import { haptic, useLive, useNow, useWakeLock } from "@/lib/client/hooks";
import { startRun, updateRun } from "@/lib/client/run-actions";
import { q, remove, save } from "@/lib/client/store";
import { formatDate, formatDuration } from "@/lib/dates";
import {
  addLap,
  formatKm,
  isEmptyRun,
  isTimerRunning,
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
import type { DailyHabit, LapKind, Run } from "@/lib/types";

const KIND_LABEL: Record<LapKind, string> = { run: "Running", walk: "Walking" };

export default function RunPage() {
  return (
    <Suspense fallback={null}>
      <RunLogger />
    </Suspense>
  );
}

function RunLogger() {
  useAppBoot();
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const isNew = params.get("new") === "1";
  const run = useLive(() => q.run(id).then((r) => r ?? null), [id]);
  const running = !!run && isTimerRunning(run);
  useWakeLock(running);

  // Opened from "Log a run": create the run here, then drop ?new so Back can't re-create it.
  useEffect(() => {
    if (!isNew || !id) return;
    void startRun(id).then(() => router.replace(`/run?id=${id}`));
  }, [isNew, id, router]);

  if (run === null && !isNew) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <p className="text-muted">Run not found.</p>
        <button type="button" className="btn-ghost mt-4" onClick={() => router.push("/")}>
          Back to Today
        </button>
      </main>
    );
  }
  if (!run) return null;

  const set = (change: (r: Run) => Partial<Run>) => updateRun(run.id, change);
  const noun = runLabel(run).toLowerCase();

  // Leaving: stop a running timer, and drop a run that has nothing in it.
  const done = async () => {
    haptic(20);
    const cur = await q.run(run.id);
    if (cur && isEmptyRun(cur)) await remove("runs", cur.id);
    else if (cur && isTimerRunning(cur)) await updateRun(cur.id, (r) => stopTimer(r));
    router.push("/");
  };

  const discard = async () => {
    if (!confirm(`Delete this ${noun}?`)) return;
    await remove("runs", run.id);
    router.replace("/");
  };

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="flex items-center gap-1 px-2">
          <button type="button" className="btn-icon" onClick={() => void done()} aria-label="Back">
            <IconBack size={22} />
          </button>
          <p className="min-w-0 flex-1 truncate font-semibold">
            {runLabel(run)} <span className="font-normal text-muted">· {formatDate(run.date)}</span>
          </p>
          <SyncIndicator />
          <button type="button" className="btn-icon text-muted" onClick={() => void discard()} aria-label={`Delete ${noun}`}>
            <IconTrash size={20} />
          </button>
        </div>
      </header>

      <main className="space-y-3 px-4 pt-4 pb-12">
        <Summary run={run} />

        <Card className="space-y-3">
          {/* Each tab has its own lap counter; the total above adds both. */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Lap type">
            {(["run", "walk"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={run.kind === k}
                onClick={() => void set(() => ({ kind: k }))}
                className={`min-h-11 rounded-xl text-[15px] font-medium transition-colors ${run.kind === k ? "bg-surface text-text shadow" : "text-muted"}`}
              >
                {KIND_LABEL[k]} <span className="num text-muted">· {lapCount(run, k)}</span>
              </button>
            ))}
          </div>
          <Stepper
            key={run.kind}
            label={`${KIND_LABEL[run.kind]} laps`}
            caption={`${KIND_LABEL[run.kind]} laps`}
            size="lg"
            value={lapCount(run, run.kind)}
            max={500}
            onChange={(v) => void set((r) => setLapCount(r, r.kind, v ?? 0))}
          />
          <Stepper
            label="Lap distance"
            caption="Lap distance (both)"
            unit="m"
            value={run.lap_m}
            step={10}
            min={1}
            max={5000}
            decimal
            onChange={(v) => void set(() => ({ lap_m: v && v > 0 ? v : run.lap_m }))}
          />
        </Card>

        <LapTimer run={run} set={set} />

        <TodaySteps date={run.date} />
      </main>

      <div className="px-4 pb-10">
        <button type="button" className="btn-primary w-full text-lg" onClick={() => void done()}>
          Done
        </button>
      </div>
    </div>
  );
}

/** The day's step count. It belongs to the day (daily_habits), not to this run. */
function TodaySteps({ date }: { date: string }) {
  const habit = useLive(() => q.all("daily_habits").then((rows) => rows.find((h) => h.id === date) ?? null), [date]);
  if (habit === undefined) return null;
  const setSteps = (v: number | null) => {
    const cur: Omit<DailyHabit, "updated_at"> = habit ?? {
      id: date,
      date,
      protein: false,
      steps: false,
      sleep: false,
      activity_done: false,
      activity_minutes: null,
      deleted: false,
    };
    void save("daily_habits", { ...cur, steps_count: v });
  };
  return (
    <Card>
      <p className="label mb-1">Steps for the day</p>
      <p className="mb-3 text-xs text-muted">Your total for {formatDate(date, { weekday: "long" })}, not just this run. Also on the Today screen.</p>
      <Stepper label="Steps today" caption="Steps" value={habit?.steps_count ?? null} step={500} max={100000} onChange={setSteps} />
    </Card>
  );
}

function Summary({ run }: { run: Run }) {
  const now = useNow(1000);
  const km = runKm(run);
  const secs = runElapsed(run, now);
  const pace = pacePerKm(secs, km);
  return (
    <Card className="text-center">
      <p className="label">Total distance</p>
      <p className="num mt-1 text-6xl font-semibold tracking-tight" aria-live="polite">
        {formatKm(km)}
        <span className="ml-1 text-2xl text-muted">km</span>
      </p>
      <p className="num mt-1 text-sm text-muted">
        {totalLaps(run)} {totalLaps(run) === 1 ? "lap" : "laps"} × {run.lap_m} m
        {secs > 0 && <> · {formatDuration(secs)}</>}
        {pace && <> · {pace} /km</>}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {(["run", "walk"] as const).map((k) => (
          <div key={k} className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-xs text-muted">{KIND_LABEL[k]}</p>
            <p className="num text-lg font-semibold">
              {formatKm(runKm(run, k))} <span className="text-xs font-normal text-muted">km</span>
            </p>
            <p className="num text-xs text-muted">
              {lapCount(run, k)} {lapCount(run, k) === 1 ? "lap" : "laps"}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function LapTimer({ run, set }: { run: Run; set: (change: (r: Run) => Partial<Run>) => Promise<void> }) {
  const now = useNow(250);
  const running = isTimerRunning(run);
  const secs = runElapsed(run, now);
  const splits = lapSplits(run.lap_times);
  const kinds = timedLapKinds(run);
  const lastLapAt = run.lap_times[run.lap_times.length - 1] ?? 0;
  const hasTime = secs > 0;

  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <p className="label">Lap timer</p>
        <p className="text-xs text-muted">Optional</p>
      </div>
      <p className="num mt-2 text-center text-5xl font-semibold" role="timer" aria-label={`Time ${formatDuration(secs)}`}>
        {formatDuration(secs)}
      </p>
      {running && run.lap_times.length > 0 && <p className="num mt-1 text-center text-sm text-muted">This lap {formatDuration(secs - lastLapAt)}</p>}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {running ? (
          <>
            {/* One button per kind, so you never have to switch tabs mid-lap. */}
            {(["run", "walk"] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`min-h-16 ${run.kind === k ? "btn-primary" : "btn-ghost"}`}
                onClick={() => {
                  haptic(25);
                  void set((r) => ({ ...addLap(r, k), kind: k }));
                }}
              >
                + {KIND_LABEL[k]} lap
              </button>
            ))}
            <button type="button" className="btn-ghost col-span-2" onClick={() => void set((r) => stopTimer(r))}>
              <IconPause size={18} /> Stop timer
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn-ghost"
              disabled={!hasTime}
              onClick={() => {
                if (confirm("Reset the timer and lap times? Laps stay as they are.")) void set(() => resetTimer());
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                haptic(20);
                void set((r) => startTimer(r));
              }}
            >
              <IconPlay size={18} /> {hasTime ? "Resume" : "Start"}
            </button>
          </>
        )}
      </div>
      {running && <p className="mt-2 text-center text-xs text-muted">Each time you pass the start line, tap the lap you just did: running or walking.</p>}

      {!running && (
        <div className="mt-4">
          <p className="mb-2 text-xs text-muted">No timer? Type the time instead.</p>
          <Stepper
            label="Time in minutes"
            caption="Time"
            unit="min"
            value={run.duration_seconds ? Math.round(run.duration_seconds / 60) : null}
            max={600}
            onChange={(v) => void set(() => ({ duration_seconds: v ? v * 60 : null }))}
          />
        </div>
      )}

      {splits.length > 0 && (
        <ol className="mt-4 divide-y divide-line border-t border-line">
          {splits
            .map((s, i) => ({ s, i }))
            .reverse()
            .map(({ s, i }) => (
              <li key={i} className="num flex justify-between py-2 text-sm">
                <span className="text-muted">
                  Lap {i + 1} · {kinds[i] === "walk" ? "walking" : "running"}
                </span>
                <span>{formatDuration(s)}</span>
              </li>
            ))}
        </ol>
      )}
    </Card>
  );
}
