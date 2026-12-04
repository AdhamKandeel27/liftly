"use client";
import { useEffect, useState } from "react";
import { useLive, useSyncStatus, useToday } from "@/lib/client/hooks";
import { q, save } from "@/lib/client/store";
import { formatDate, nextSunday } from "@/lib/dates";
import { DEFAULT_SETTINGS } from "@/lib/types";
import { Stepper } from "./stepper";

/** First launch: ask for the program start date (default: next Sunday). */
export function Onboarding() {
  const sync = useSyncStatus();
  const has = useLive(() => q.hasSettings());
  const settings = useLive(() => q.settings());
  const today = useToday();
  const [start, setStart] = useState("");
  const [weight, setWeight] = useState<number | null>(DEFAULT_SETTINGS.body_weight);
  useEffect(() => setStart(nextSunday(today)), [today]);

  // Wait for the first pull so a new device doesn't overwrite server settings.
  if (!sync.ready || has !== false || !settings) return null;

  const submit = async () => {
    if (!start) return;
    await save("user_settings", { ...settings, start_date: start, body_weight: weight ?? DEFAULT_SETTINGS.body_weight, deleted: false });
    if (weight) await save("body_metrics", { id: today, date: today, weight, waist: null, deleted: false });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-labelledby="ob-title">
      <div className="animate-sheet pb-safe w-full max-w-lg rounded-t-3xl border-t border-line bg-surface px-5 pt-6">
        <h2 id="ob-title" className="text-2xl font-semibold tracking-tight">
          Let&apos;s set your start
        </h2>
        <p className="mt-1 text-sm text-muted">Program weeks count from this date. Weeks run Sunday to Saturday.</p>
        <div className="mt-6 space-y-5">
          <label className="block">
            <span className="label">Program start date</span>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="field mt-2 w-full text-base" />
            {start && <span className="mt-1 block text-xs text-muted">{formatDate(start, { weekday: "long", day: "numeric", month: "long" })}</span>}
          </label>
          <div>
            <span className="label">Body weight today</span>
            <div className="mt-2">
              <Stepper label="Body weight" value={weight} onChange={setWeight} step={0.5} decimal suffix="kg" size="lg" />
            </div>
          </div>
        </div>
        <button type="button" className="btn-primary mt-8 mb-6 w-full" onClick={() => void submit()} disabled={!start}>
          Start
        </button>
      </div>
    </div>
  );
}
