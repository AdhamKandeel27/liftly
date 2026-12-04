"use client";
import { useState } from "react";
import { SESSION_KEYS, SESSIONS, WARMUP, WEEK_SCHEDULE, OPTIONAL_ACTIVITY, type Exercise } from "@/data/program";
import { ExerciseSheet, ExerciseThumb, useMedia } from "@/components/exercise-media";
import { Card, TabShell } from "@/components/shell";
import { WEEKDAY_SHORT } from "@/lib/dates";

function range(e: Exercise) {
  const sets = e.setsByWeek?.length ? `${e.sets}→${e.setsByWeek.at(-1)!.sets}` : String(e.sets);
  if (e.repMin === null) return `${sets} × 2 short of failure`;
  return `${sets} × ${e.repMin}-${e.repMax}${e.timed ? " s" : ""}`;
}

export default function ProgramPage() {
  const media = useMedia();
  const [sheet, setSheet] = useState<Exercise | null>(null);

  return (
    <TabShell title="Program">
      <Card>
        <p className="label">Week</p>
        <ul className="mt-2 grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_SHORT.map((d, i) => {
            const p = WEEK_SCHEDULE[i];
            const text = p === "rest" ? "Rest" : p === "optional" ? "Opt." : SESSIONS[p!].focus.split(" ")[0];
            return (
              <li key={d} className={`rounded-xl py-2 ${p !== "rest" && p !== "optional" ? "bg-accent-soft" : "bg-surface-2"}`}>
                <span className="block text-[11px] text-muted">{d}</span>
                <span className="block truncate px-0.5 text-[11px] font-semibold">{text}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-sm text-muted">
          Fri/Sat: {OPTIONAL_ACTIVITY.examples.toLowerCase()}, {OPTIONAL_ACTIVITY.minMinutes}-{OPTIONAL_ACTIVITY.maxMinutes} min. Every session: 5 min warm-up ({WARMUP.join(", ").toLowerCase()}).
        </p>
      </Card>

      {SESSION_KEYS.map((k) => {
        const s = SESSIONS[k];
        return (
          <section key={k} className="mt-6" aria-labelledby={`h-${k}`}>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 id={`h-${k}`} className="text-lg font-semibold">
                {s.focus}
              </h2>
              <span className="text-xs text-muted">
                {s.name}
                {s.inclineWalk && " · + incline walk"}
              </span>
            </div>
            {s.banners?.map((b) => (
              <p key={b.text} className="mb-2 rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent-text">
                Weeks {b.weeks.join("-")}: {b.text}
              </p>
            ))}
            <ul className="card divide-y divide-line overflow-hidden">
              {s.exercises.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setSheet(e)} className="flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left">
                    <ExerciseThumb exerciseId={e.id} media={media} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {e.supersetGroup && <span className="rounded bg-accent-soft px-1 text-[10px] font-bold text-accent-text">{e.supersetGroup}</span>}
                        <span className="truncate text-[15px] font-medium">{e.name}</span>
                      </span>
                      <span className="num block text-xs text-muted">
                        {range(e)} · {e.restSeconds}s rest{e.optional ? " · optional" : ""}
                      </span>
                      {e.note && <span className="mt-0.5 line-clamp-1 block text-xs text-muted">{e.note}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="mt-6 text-center text-xs text-muted">Edit src/data/program.ts to change the plan.</p>
      <ExerciseSheet exercise={sheet} open={!!sheet} onClose={() => setSheet(null)} media={media} />
    </TabShell>
  );
}
