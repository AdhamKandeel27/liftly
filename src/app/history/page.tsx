"use client";
import Link from "next/link";
import { useState } from "react";
import { SESSIONS } from "@/data/program";
import { IconBack, IconChevron } from "@/components/icons";
import { Card, TabShell } from "@/components/shell";
import { useLive, useToday } from "@/lib/client/hooks";
import { q } from "@/lib/client/store";
import { addDays, formatDate, formatDuration, weekStart, WEEKDAY_SHORT } from "@/lib/dates";

function monthStart(d: string) {
  return `${d.slice(0, 7)}-01`;
}
function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

export default function HistoryPage() {
  const today = useToday();
  const [month, setMonth] = useState(() => monthStart(today));
  const [selected, setSelected] = useState<string | null>(null);
  const data = useLive(async () => {
    const sessions = await q.finishedSessions();
    const sets = await q.all("set_logs");
    const counts = new Map<string, number>();
    for (const s of sets) if (s.done) counts.set(s.session_id, (counts.get(s.session_id) ?? 0) + 1);
    return { sessions, counts };
  });

  if (!data) return <TabShell title="History">{null}</TabShell>;
  const byDate = new Map<string, number>();
  for (const s of data.sessions) byDate.set(s.date, (byDate.get(s.date) ?? 0) + 1);

  // Calendar grid: weeks start on Sunday.
  const first = weekStart(month);
  const nextMonth = shiftMonth(month, 1);
  const cells: string[] = [];
  for (let d = first; d < nextMonth || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);

  const list = selected ? data.sessions.filter((s) => s.date === selected) : data.sessions;
  const monthCount = data.sessions.filter((s) => s.date.startsWith(month.slice(0, 7))).length;

  return (
    <TabShell title="History">
      <Card>
        <div className="flex items-center justify-between">
          <button type="button" className="btn-icon text-muted" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
            <IconBack size={20} />
          </button>
          <div className="text-center">
            <p className="font-semibold">{formatDate(month, { month: "long", year: "numeric" })}</p>
            <p className="text-xs text-muted">{monthCount} workouts</p>
          </div>
          <button type="button" className="btn-icon text-muted" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
            <IconChevron size={20} />
          </button>
        </div>
        <div className="mt-2 grid grid-cols-7 text-center text-[11px] text-muted" aria-hidden>
          {WEEKDAY_SHORT.map((d) => (
            <span key={d} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Workout calendar">
          {cells.map((d) => {
            const inMonth = d.startsWith(month.slice(0, 7));
            const n = byDate.get(d) ?? 0;
            const isSel = selected === d;
            return (
              <button
                key={d}
                type="button"
                role="gridcell"
                disabled={!n}
                onClick={() => setSelected(isSel ? null : d)}
                aria-label={`${formatDate(d, { weekday: "long", day: "numeric", month: "long" })}${n ? `, ${n} workout${n > 1 ? "s" : ""}` : ""}`}
                aria-selected={isSel}
                className={`num flex aspect-square items-center justify-center rounded-xl text-sm transition-colors ${
                  n ? (isSel ? "bg-text text-bg font-semibold" : "bg-accent font-semibold text-accent-ink") : inMonth ? "text-text" : "text-muted/40"
                } ${d === today && !n ? "ring-1 ring-accent" : ""}`}
              >
                {Number(d.slice(8))}
              </button>
            );
          })}
        </div>
      </Card>

      <div className="mt-5 mb-2 flex items-center justify-between">
        <h2 className="label">{selected ? formatDate(selected, { weekday: "long", day: "numeric", month: "long" }) : "All workouts"}</h2>
        {selected && (
          <button type="button" className="min-h-12 text-sm text-accent-text" onClick={() => setSelected(null)}>
            Show all
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">No workouts yet. The first one is the hardest.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((s) => (
            <li key={s.id}>
              <Link href={`/workout?id=${s.id}`} className="card flex min-h-16 items-center gap-3 px-4 py-3">
                <div className="num w-11 shrink-0 text-center">
                  <p className="text-[11px] text-muted uppercase">{formatDate(s.date, { month: "short" })}</p>
                  <p className="text-xl font-semibold">{Number(s.date.slice(8))}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{SESSIONS[s.session_key].focus}</p>
                  <p className="num text-xs text-muted">
                    {formatDuration(s.duration_seconds ?? 0)} · {data.counts.get(s.id) ?? 0} sets{s.incline_walk ? " · incline walk" : ""}
                  </p>
                </div>
                <IconChevron size={18} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </TabShell>
  );
}
