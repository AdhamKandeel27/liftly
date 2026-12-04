"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { DELOAD_TEXT, EXERCISES, SESSIONS, WARMUP, type Exercise } from "@/data/program";
import { ExerciseSheet, useMedia } from "@/components/exercise-media";
import { IconBack, IconCheck, IconFlame, IconTrash } from "@/components/icons";
import { ExerciseBlock } from "@/components/logger/exercise-block";
import { RestBar, SessionClock, restTimer } from "@/components/logger/timers";
import { Card, SyncIndicator, Toggle, useAppBoot } from "@/components/shell";
import { haptic, useLive, useWakeLock } from "@/lib/client/hooks";
import { patch, q, remove } from "@/lib/client/store";
import { formatDate, formatDuration, isDeloadWeek, programWeek } from "@/lib/dates";
import type { SetLog, WorkoutSession } from "@/lib/types";
import { lastPerformance, personalBests, suggestionFor, type LastPerformance } from "@/lib/workout";

export default function WorkoutPage() {
  return (
    <Suspense fallback={null}>
      <Logger />
    </Suspense>
  );
}

function Logger() {
  useAppBoot();
  const router = useRouter();
  const id = useSearchParams().get("id") ?? "";
  const session = useLive(() => q.session(id), [id]);
  const sets = useLive(() => q.setsForSession(id), [id]);
  const settings = useLive(() => q.settings());
  const media = useMedia();
  const [sheetEx, setSheetEx] = useState<Exercise | null>(null);
  const [summary, setSummary] = useState(false);
  const [history, setHistory] = useState<{ last: Map<string, LastPerformance | null>; all: SetLog[]; sessions: Map<string, WorkoutSession> } | null>(null);
  const [warmOpen, setWarmOpen] = useState<boolean | null>(null);

  const editing = !!session?.finished_at && !summary;
  useWakeLock(!!session && !session.finished_at);

  // History for "last time" lines: loaded once per session/swap change (not on every tap).
  const swapsKey = JSON.stringify(session?.swaps ?? {});
  useEffect(() => {
    if (!session) return;
    let alive = true;
    (async () => {
      const allSets = await q.all("set_logs");
      const sessions = new Map((await q.all("workout_sessions")).map((s) => [s.id, s]));
      const last = new Map<string, LastPerformance | null>();
      for (const ex of SESSIONS[session.session_key].exercises) {
        const variant = session.swaps[ex.id] ?? null;
        last.set(ex.id, lastPerformance(allSets, sessions, ex.id, variant, session.id, session.started_at));
      }
      if (alive) setHistory({ last, all: allSets, sessions });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, swapsKey]);

  const byExercise = useMemo(() => {
    const m = new Map<string, SetLog[]>();
    for (const s of sets ?? []) m.set(s.exercise_id, [...(m.get(s.exercise_id) ?? []), s]);
    return m;
  }, [sets]);

  if (session === undefined && sets !== undefined) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <p className="text-muted">Workout not found.</p>
        <button type="button" className="btn-ghost mt-4" onClick={() => router.push("/")}>
          Back to Today
        </button>
      </main>
    );
  }
  if (!session || !sets || !settings) return null;

  const program = SESSIONS[session.session_key];
  const week = Math.max(1, programWeek(settings.start_date, session.date));
  const banners = (program.banners ?? []).filter((b) => b.weeks.includes(week));
  const warmDone = WARMUP.every((_, i) => session.warmup[i]);
  const showWarm = warmOpen ?? !warmDone;
  const doneSets = sets.filter((s) => s.done).length;

  const setSession = (changes: Partial<WorkoutSession>) => patch("workout_sessions", session.id, changes);

  const finish = async () => {
    const now = new Date();
    haptic([40, 60, 40]);
    restTimer.stop();
    await setSession({
      finished_at: now.toISOString(),
      duration_seconds: Math.round((now.getTime() - Date.parse(session.started_at)) / 1000),
    });
    setSummary(true);
    window.scrollTo({ top: 0 });
  };

  const discard = async () => {
    if (!confirm(session.finished_at ? "Delete this workout from history?" : "Discard this workout?")) return;
    for (const s of sets) await remove("set_logs", s.id);
    await remove("workout_sessions", session.id);
    restTimer.stop();
    router.replace(session.finished_at ? "/history" : "/");
  };

  const scrollToNext = (exId: string) => {
    const list = program.exercises.filter((e) => !session.skipped.includes(e.id) && !e.optional);
    const idx = list.findIndex((e) => e.id === exId);
    const next = list.slice(idx + 1).find((e) => (byExercise.get(e.id) ?? []).some((s) => !s.done));
    if (next) setTimeout(() => document.getElementById(`ex-${next.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  };

  /* ---------- finish summary ---------- */
  if (summary && session.finished_at) {
    const pbs = history ? personalBests(sets, history.all, EXERCISES, session.started_at, history.sessions) : [];
    return (
      <main className="pt-safe mx-auto flex min-h-dvh max-w-lg flex-col px-5 pb-10">
        <div className="animate-rise flex-1 pt-14">
          <span className="text-accent">
            <IconFlame size={44} />
          </span>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">Workout done</h1>
          <p className="mt-1 text-muted">
            {program.focus} · {formatDate(session.date)}
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            <Card>
              <p className="label">Duration</p>
              <p className="num mt-1 text-3xl font-semibold">{formatDuration(session.duration_seconds ?? 0)}</p>
            </Card>
            <Card>
              <p className="label">Sets</p>
              <p className="num mt-1 text-3xl font-semibold">{doneSets}</p>
            </Card>
          </div>
          <Card className="mt-3">
            <p className="label">Personal bests</p>
            {pbs.length ? (
              <ul className="mt-2 space-y-1.5">
                {pbs.map((p) => (
                  <li key={p.exerciseId} className="flex items-center gap-2 text-[15px]">
                    <span className="text-accent">
                      <IconCheck size={16} />
                    </span>
                    {p.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">None this time. Consistency is what builds them.</p>
            )}
          </Card>
          {program.inclineWalk && (
            <Card className="mt-3 py-2">
              <Toggle label="15 min incline walk" sub="Easy pace, steady breathing" checked={session.incline_walk} onChange={(v) => void setSession({ incline_walk: v })} />
            </Card>
          )}
        </div>
        <button type="button" className="btn-primary mt-8 w-full" onClick={() => router.push("/")}>
          Done
        </button>
      </main>
    );
  }

  /* ---------- logger ---------- */
  let groupIndex: Record<string, number> = {};
  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="flex items-center gap-1 px-2">
          <button type="button" className="btn-icon" onClick={() => router.push(editing ? "/history" : "/")} aria-label="Back">
            <IconBack size={22} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">
              {program.focus}
              {editing && <span className="font-normal text-muted"> · {formatDate(session.date)}</span>}
            </p>
          </div>
          <SyncIndicator />
          <button type="button" className="btn-icon text-muted" onClick={() => void discard()} aria-label={session.finished_at ? "Delete workout" : "Discard workout"}>
            <IconTrash size={20} />
          </button>
        </div>
        <div className="px-4 pb-3">
          <SessionClock startedAt={session.started_at} finishedAt={session.finished_at} />
        </div>
      </header>

      <main className="space-y-3 px-4 pt-4 pb-40">
        {isDeloadWeek(week) && <div className="rounded-2xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-text">{DELOAD_TEXT}</div>}
        {banners.map((b) => (
          <div key={b.text} className="rounded-2xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-text">
            {b.text}
          </div>
        ))}

        {/* Warm-up */}
        <div className="card">
          <button type="button" className="flex min-h-14 w-full items-center justify-between px-4" onClick={() => setWarmOpen(!showWarm)} aria-expanded={showWarm}>
            <span className="font-semibold">Warm-up · 5 min</span>
            <span className="num text-sm text-muted">
              {session.warmup.filter(Boolean).length}/{WARMUP.length}
            </span>
          </button>
          {showWarm && (
            <ul className="px-2 pb-2">
              {WARMUP.map((w, i) => {
                const on = !!session.warmup[i];
                return (
                  <li key={w}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left"
                      onClick={() => {
                        haptic(10);
                        const next = WARMUP.map((_, j) => (j === i ? !on : !!session.warmup[j]));
                        void setSession({ warmup: next });
                        if (next.every(Boolean)) setWarmOpen(false);
                      }}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${on ? "bg-accent text-accent-ink" : "border-2 border-line"}`}>
                        {on && <IconCheck size={16} />}
                      </span>
                      <span className={on ? "text-muted line-through" : ""}>{w}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {program.exercises.map((ex) => {
          let tag: string | undefined;
          if (ex.supersetGroup) {
            groupIndex = { ...groupIndex, [ex.supersetGroup]: (groupIndex[ex.supersetGroup] ?? 0) + 1 };
            tag = `${ex.supersetGroup}${groupIndex[ex.supersetGroup]}`;
          }
          const last = history?.last.get(ex.id) ?? null;
          return (
            <ExerciseBlock
              key={ex.id}
              ex={ex}
              tag={tag}
              session={session}
              sets={byExercise.get(ex.id) ?? []}
              last={last}
              suggestion={suggestionFor(ex, last, week, settings.increments)}
              settings={settings}
              media={media}
              week={week}
              onOpen={() => setSheetEx(ex)}
              onAllDone={() => scrollToNext(ex.id)}
            />
          );
        })}

        {editing ? (
          <button type="button" className="btn-primary mt-6 w-full" onClick={() => router.push("/history")}>
            Done editing
          </button>
        ) : (
          <button type="button" className="btn-primary mt-6 w-full" onClick={() => void finish()}>
            Finish workout · {doneSets} sets
          </button>
        )}
        {editing && program.inclineWalk && (
          <Card className="py-2">
            <Toggle label="15 min incline walk" checked={session.incline_walk} onChange={(v) => void setSession({ incline_walk: v })} />
          </Card>
        )}
      </main>

      <RestBar />
      <ExerciseSheet
        exercise={sheetEx}
        open={!!sheetEx}
        onClose={() => setSheetEx(null)}
        media={media}
        currentVariant={sheetEx ? (session.swaps[sheetEx.id] ?? null) : null}
        onSwap={async (variant) => {
          if (!sheetEx) return;
          const swaps = { ...session.swaps };
          if (variant) swaps[sheetEx.id] = variant;
          else delete swaps[sheetEx.id];
          await setSession({ swaps });
          // Re-tag sets not yet done with the new variant.
          for (const s of byExercise.get(sheetEx.id) ?? []) if (!s.done) await patch("set_logs", s.id, { variant });
          setSheetEx(null);
        }}
      />
    </div>
  );
}
