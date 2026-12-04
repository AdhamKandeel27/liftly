"use client";
import { useEffect, useState } from "react";
import type { Exercise } from "@/data/program";
import { haptic, primeAudio, useNow } from "@/lib/client/hooks";
import { patch, remove, save, saveMany } from "@/lib/client/store";
import { buildSetRows } from "@/lib/client/workout-actions";
import { formatDuration } from "@/lib/dates";
import { incrementFor, type Suggestion } from "@/lib/progression";
import type { SetLog, UserSettings, WorkoutSession } from "@/lib/types";
import { formatSets, type LastPerformance } from "@/lib/workout";
import { ExerciseThumb } from "../exercise-media";
import { IconCheck, IconMinus, IconPause, IconPlay, IconPlus, IconSkip, IconSwap } from "../icons";
import { Stepper } from "../stepper";
import { restTimer } from "./timers";

interface Props {
  ex: Exercise;
  tag?: string; // "A1", "B2"
  session: WorkoutSession;
  sets: SetLog[];
  last: LastPerformance | null;
  suggestion: Suggestion;
  settings: UserSettings;
  media: Record<string, string> | undefined;
  week: number;
  onOpen: () => void;
  onAllDone: () => void;
}

function rangeText(ex: Exercise) {
  const sets = `${ex.sets} ${ex.sets === 1 ? "set" : "sets"}`;
  if (ex.repMin === null) return `${sets} · 2 reps short of failure`;
  return `${sets} · ${ex.repMin}-${ex.repMax} ${ex.timed ? "s" : "reps"}`;
}

export function ExerciseBlock({ ex, tag, session, sets, last, suggestion, settings, media, week, onOpen, onAllDone }: Props) {
  const skipped = session.skipped.includes(ex.id);
  const variant = session.swaps[ex.id] ?? null;
  const allDone = sets.length > 0 && sets.every((s) => s.done);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [showOptional, setShowOptional] = useState(sets.some((s) => s.done));
  const firstOpen = sets.findIndex((s) => !s.done);
  const active = expanded ?? (firstOpen === -1 ? null : firstOpen);
  const step = incrementFor(ex, settings.increments) || 2.5;
  const weighted = !ex.timed && ex.type !== "bodyweight";

  /** What still needs entering before a set can be marked done, or null. */
  const missing = (s: SetLog): string | null => {
    if (ex.timed) return s.seconds ? null : "Use the stopwatch or enter the seconds";
    if (weighted && s.weight === null) return "Enter the weight";
    if (!s.reps) return "Enter the reps";
    return null;
  };

  /** Compact text for a set row: always shows every field, "?" where empty. */
  const rowText = (s: SetLog): string => {
    if (ex.timed) return s.seconds ? `${s.seconds} s` : "? s";
    const reps = s.reps ?? "?";
    if (!weighted) return `${reps} reps`;
    return `${s.weight ?? "?"} kg × ${reps}`;
  };

  const setSession = (changes: Partial<WorkoutSession>) => void patch("workout_sessions", session.id, changes);

  const complete = async (row: SetLog, extra: Partial<SetLog> = {}) => {
    primeAudio();
    const changes: Partial<SetLog> = { ...extra, done: true };
    if (!ex.timed && (extra.reps ?? row.reps) === null) changes.reps = ex.repMin ?? 0;
    await patch("set_logs", row.id, changes);
    haptic(35);
    setExpanded(null);
    restTimer.start(ex.restSeconds, ex.name);
    const remaining = sets.filter((s) => !s.done && s.id !== row.id);
    if (remaining.length === 0) onAllDone();
  };

  /**
   * Edit a value and carry it forward to later sets that are not done yet and
   * still hold the old value, so changing set 1 to 40 kg sets the rest too.
   */
  const edit = (row: SetLog, key: "weight" | "reps", value: number | null) => {
    const old = row[key];
    void patch("set_logs", row.id, { [key]: value });
    for (const s of sets) {
      if (s.set_index > row.set_index && !s.done && (s[key] === old || s[key] === null)) void patch("set_logs", s.id, { [key]: value });
    }
  };

  const undo = (row: SetLog) => {
    void patch("set_logs", row.id, { done: false });
    setExpanded(row.set_index);
  };

  const addSet = async () => {
    const nextIndex = (sets[sets.length - 1]?.set_index ?? -1) + 1;
    const rows = await buildSetRows(ex, session, variant, week, nextIndex, 1);
    const prev = sets[sets.length - 1];
    if (prev && rows[0]) {
      rows[0].weight = prev.weight;
      rows[0].reps = prev.reps;
    }
    await saveMany("set_logs", rows);
  };

  const removeSet = async () => {
    const lastOpen = [...sets].reverse().find((s) => !s.done) ?? sets[sets.length - 1];
    if (lastOpen) await remove("set_logs", lastOpen.id);
  };

  /* ---- optional + skipped states ---- */
  if (skipped) {
    return (
      <div className="card flex min-h-14 items-center justify-between px-4 opacity-70">
        <span className="text-[15px] text-muted line-through">{ex.name}</span>
        <button type="button" className="btn-ghost min-h-10 text-sm" onClick={() => setSession({ skipped: session.skipped.filter((x) => x !== ex.id) })}>
          Undo skip
        </button>
      </div>
    );
  }
  if (ex.optional && !showOptional) {
    return (
      <button type="button" className="card flex min-h-16 w-full items-center gap-3 px-4 text-left" onClick={() => setShowOptional(true)} aria-expanded={false}>
        <ExerciseThumb exerciseId={ex.id} media={media} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] text-muted">{ex.name}</span>
          <span className="text-xs text-muted">{rangeText(ex)}</span>
        </span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold tracking-wide text-muted uppercase">optional</span>
      </button>
    );
  }

  return (
    <section id={`ex-${ex.id}`} className={`card scroll-mt-28 overflow-hidden ${allDone ? "opacity-80" : ""}`} aria-label={ex.name}>
      <div className="flex items-start gap-3 p-4 pb-3">
        <button type="button" onClick={onOpen} className="shrink-0 rounded-xl" aria-label={`Show ${ex.name} details`}>
          <ExerciseThumb exerciseId={ex.id} media={media} />
        </button>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block text-left">
            <span className="flex flex-wrap items-center gap-1.5">
              {tag && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-bold text-accent-text">{tag}</span>}
              {ex.optional && <span className="text-[11px] font-semibold text-muted uppercase">optional</span>}
              {allDone && (
                <span className="text-accent">
                  <IconCheck size={16} />
                </span>
              )}
            </span>
            <span className="block text-[17px] leading-snug font-semibold">{variant ?? ex.name}</span>
            {variant && <span className="block text-xs text-muted">instead of {ex.name}</span>}
          </button>
          <p className="num mt-0.5 text-xs text-muted">
            {rangeText(ex)} · rest {ex.restSeconds} s
          </p>
        </div>
        <div className="-mt-1 -mr-2 flex">
          {ex.alternatives.length > 0 && (
            <button type="button" className="btn-icon text-muted" onClick={onOpen} aria-label="Swap exercise">
              <IconSwap size={20} />
            </button>
          )}
          <button type="button" className="btn-icon text-muted" onClick={() => setSession({ skipped: [...session.skipped, ex.id] })} aria-label={`Skip ${ex.name}`}>
            <IconSkip size={20} />
          </button>
        </div>
      </div>

      <div className="px-4 pb-1 text-[13px]">
        <p className="text-muted">
          {last ? (
            <>
              Last time: <span className="num text-text">{formatSets(last.sets, ex.timed)}</span>
            </>
          ) : (
            "No history yet"
          )}
        </p>
        <p className="mt-0.5 text-accent-text">{suggestion.text}</p>
      </div>

      <ol className="mt-2">
        {sets.map((s, i) =>
          i === active ? (
            <li key={s.id} className="animate-rise border-t border-line bg-surface-2/40 px-4 py-3">
              <p className="mb-2 text-xs font-medium text-muted">
                Set {i + 1} of {sets.length}
              </p>
              {ex.timed ? (
                <TimedSet row={s} onDone={(secs) => void complete(s, { seconds: secs })} onChange={(p) => void patch("set_logs", s.id, p)} />
              ) : (
                <div className="space-y-2">
                  {weighted && (
                    <Stepper label={`Set ${i + 1} weight`} caption="Weight" unit="kg" value={s.weight} onChange={(v) => edit(s, "weight", v)} step={step} decimal size="lg" />
                  )}
                  <Stepper label={`Set ${i + 1} reps`} caption="Reps" value={s.reps} onChange={(v) => edit(s, "reps", v)} step={1} size="lg" />
                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={!!missing(s)}
                    aria-describedby={missing(s) ? `need-${s.id}` : undefined}
                    onClick={() => (s.done ? setExpanded(null) : void complete(s))}
                  >
                    <IconCheck size={22} />
                    {s.done ? "Save" : "Done"}
                  </button>
                  {missing(s) && (
                    <p id={`need-${s.id}`} className="text-center text-xs text-muted">
                      {missing(s)}
                    </p>
                  )}
                </div>
              )}
            </li>
          ) : (
            <li key={s.id} className="flex min-h-14 items-center border-t border-line pl-4">
              <button type="button" className="flex min-h-14 flex-1 items-center gap-3 text-left" onClick={() => setExpanded(i)} aria-label={`Edit set ${i + 1}`}>
                <span className="num w-5 text-sm text-muted">{i + 1}</span>
                <span className={`num text-lg ${s.done ? "font-semibold" : "text-muted"}`}>
                  {rowText(s)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => (s.done ? undo(s) : missing(s) ? setExpanded(i) : void complete(s))}
                className={`btn-icon mr-2 h-12 w-12 ${s.done ? "animate-pop bg-accent text-accent-ink" : "border-2 border-line text-muted"}`}
                aria-label={s.done ? `Set ${i + 1} done. Tap to undo` : `Mark set ${i + 1} done`}
                aria-pressed={s.done}
              >
                <IconCheck size={20} />
              </button>
            </li>
          ),
        )}
      </ol>
      <div className="flex border-t border-line">
        <button type="button" className="flex min-h-12 flex-1 items-center justify-center gap-1.5 text-sm text-muted" onClick={() => void addSet()}>
          <IconPlus size={16} /> Add set
        </button>
        {sets.length > 1 && (
          <button type="button" className="flex min-h-12 flex-1 items-center justify-center gap-1.5 border-l border-line text-sm text-muted" onClick={() => void removeSet()}>
            <IconMinus size={16} /> Remove set
          </button>
        )}
      </div>
    </section>
  );
}

/** Stopwatch for dead hangs and planks. Logs seconds. */
function TimedSet({ row, onDone, onChange }: { row: SetLog; onDone: (secs: number) => void; onChange: (p: Partial<SetLog>) => void }) {
  const [since, setSince] = useState<number | null>(null);
  const now = useNow(since ? 100 : 1000);
  const elapsed = since ? Math.floor((now - since) / 1000) : (row.seconds ?? 0);

  useEffect(() => {
    if (since) primeAudio();
  }, [since]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-full ${since ? "bg-surface-2 ring-2 ring-accent" : "bg-accent text-accent-ink"}`}
          aria-label={since ? "Stop stopwatch" : "Start stopwatch"}
          onClick={() => {
            if (since) {
              const secs = Math.max(1, Math.round((Date.now() - since) / 1000));
              setSince(null);
              haptic(30);
              onDone(secs);
            } else {
              haptic(15);
              setSince(Date.now());
            }
          }}
        >
          {since ? <IconPause size={30} /> : <IconPlay size={30} />}
        </button>
        <div className="flex-1 text-center">
          <p className="num text-5xl font-semibold" aria-live="off">
            {since ? formatDuration(elapsed) : `${elapsed} s`}
          </p>
          <p className="text-xs text-muted">{since ? "Tap to stop" : "Tap to start"}</p>
        </div>
      </div>
      {!since && (
        <div className="flex gap-2">
          <div className="flex-1">
            <Stepper label="Seconds" caption="Time" unit="s" value={row.seconds} onChange={(v) => onChange({ seconds: v })} step={5} />
          </div>
          <button type="button" className="btn-primary min-h-14 shrink-0 px-5" onClick={() => onDone(row.seconds ?? 0)} disabled={!row.seconds}>
            <IconCheck size={20} /> Done
          </button>
        </div>
      )}
    </div>
  );
}
