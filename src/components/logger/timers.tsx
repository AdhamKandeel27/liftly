"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { TARGET_MINUTES } from "@/data/program";
import { beep, haptic, useNow } from "@/lib/client/hooks";
import { formatDuration } from "@/lib/dates";

/* ---------- rest timer store (survives reloads via localStorage) ---------- */

interface Rest {
  endsAt: number;
  total: number;
  label: string;
}
const KEY = "showup-rest";
let rest: Rest | null = null;
const subs = new Set<() => void>();
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    rest = raw ? (JSON.parse(raw) as Rest) : null;
    if (rest && rest.endsAt < Date.now()) rest = null; // ended while the app was closed
  } catch {
    rest = null;
  }
}
function emit() {
  try {
    if (rest) localStorage.setItem(KEY, JSON.stringify(rest));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  for (const s of subs) s();
}
let loaded = false;
export const restTimer = {
  start(seconds: number, label: string) {
    if (seconds <= 0) return;
    rest = { endsAt: Date.now() + seconds * 1000, total: seconds, label };
    emit();
  },
  add(seconds: number) {
    if (!rest) return;
    rest = { ...rest, endsAt: rest.endsAt + seconds * 1000, total: rest.total + seconds };
    emit();
  },
  stop() {
    rest = null;
    emit();
  },
  subscribe(fn: () => void) {
    if (!loaded) {
      loaded = true;
      load();
    }
    subs.add(fn);
    return () => subs.delete(fn);
  },
  get: () => rest,
};

export function RestBar() {
  const r = useSyncExternalStore(restTimer.subscribe, restTimer.get, () => null);
  const now = useNow(250);
  const firedFor = useRef<number | null>(null);
  const remaining = r ? Math.ceil((r.endsAt - now) / 1000) : 0;

  useEffect(() => {
    if (!r) return;
    if (remaining <= 0 && firedFor.current !== r.endsAt) {
      firedFor.current = r.endsAt;
      haptic([250, 120, 250]);
      beep();
    }
    if (remaining <= -4) restTimer.stop(); // linger briefly on "Go"
  }, [r, remaining]);

  if (!r) return null;
  const pct = Math.min(1, Math.max(0, 1 - (r.endsAt - now) / (r.total * 1000)));
  const over = remaining <= 0;

  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur" role="timer" aria-live="off">
      <div className="h-1 bg-surface-2">
        <div className="h-full bg-accent transition-[width] duration-200 ease-linear" style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted">{over ? "Rest done" : `Rest · ${r.label}`}</p>
          <p className={`num text-3xl font-semibold ${over ? "text-accent-text" : ""}`} aria-live={over ? "assertive" : "off"}>
            {over ? "Go" : formatDuration(remaining)}
          </p>
        </div>
        <button type="button" className="btn-ghost num" onClick={() => restTimer.add(15)} aria-label="Add 15 seconds">
          +15s
        </button>
        <button type="button" className="btn-ghost" onClick={() => restTimer.stop()}>
          Skip
        </button>
      </div>
    </div>
  );
}

/** Elapsed session time with soft markers at 75 and 90 minutes. */
export function SessionClock({ startedAt, finishedAt }: { startedAt: string; finishedAt: string | null }) {
  const now = useNow(1000);
  const end = finishedAt ? Date.parse(finishedAt) : now;
  const secs = Math.max(0, (end - Date.parse(startedAt)) / 1000);
  const mins = secs / 60;
  const scale = 100; // bar spans 0-100 min
  const tone = mins >= TARGET_MINUTES.hard ? "bg-danger" : mins >= TARGET_MINUTES.soft ? "bg-accent" : "bg-accent/70";
  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between">
        <span className="num text-2xl font-semibold" aria-label={`Session time ${formatDuration(secs)}`}>
          {formatDuration(secs)}
        </span>
        <span className="text-xs text-muted">
          {mins >= TARGET_MINUTES.hard ? "Past 90 min: wrap up" : mins >= TARGET_MINUTES.soft ? "In the 75-90 min window" : `Target ${TARGET_MINUTES.soft}-${TARGET_MINUTES.hard} min`}
        </span>
      </div>
      <div className="relative mt-1.5 h-1.5 rounded-full bg-surface-2" aria-hidden>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, (mins / scale) * 100)}%` }} />
        {[TARGET_MINUTES.soft, TARGET_MINUTES.hard].map((m) => (
          <span key={m} className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-muted/70" style={{ left: `${(m / scale) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}
