"use client";
import { formatDate, WEEKDAY_SHORT } from "@/lib/dates";
import type { WeekDay } from "@/lib/schedule";
import { IconCheck } from "./icons";

export function Ring({ value, total, size = 64, stroke = 7, label }: { value: number; total: number; size?: number; stroke?: number; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total ? Math.min(1, value / total) : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        style={{ transition: "stroke-dashoffset 500ms var(--ease-snappy)" }}
      />
    </svg>
  );
}

const STATE_LABEL: Record<WeekDay["state"], string> = {
  done: "done",
  planned: "planned",
  missed: "missed",
  rest: "rest",
  optional: "optional",
  "optional-done": "activity done",
};

export function WeekStripView({ days }: { days: WeekDay[] }) {
  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="This week">
      {days.map((d, i) => {
        let dot: React.ReactNode;
        if (d.state === "done" || d.state === "optional-done")
          dot = (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-ink">
              <IconCheck size={16} />
            </span>
          );
        else if (d.state === "missed") dot = <span className="h-8 w-8 rounded-full border-2 border-dashed border-danger/70" />;
        else if (d.state === "planned") dot = <span className="h-8 w-8 rounded-full border-2 border-accent/70" />;
        else if (d.state === "optional") dot = <span className="h-8 w-8 rounded-full border border-dashed border-line" />;
        else dot = <span className="flex h-8 w-8 items-center justify-center"><span className="h-1.5 w-1.5 rounded-full bg-line" /></span>;
        return (
          <li
            key={d.date}
            className={`flex flex-col items-center gap-1.5 rounded-xl py-2 ${d.isToday ? "bg-surface-2" : ""}`}
            aria-label={`${formatDate(d.date, { weekday: "long" })}: ${STATE_LABEL[d.state]}${d.isToday ? " (today)" : ""}`}
          >
            <span className={`text-[11px] font-medium ${d.isToday ? "text-text" : "text-muted"}`}>{WEEKDAY_SHORT[i]}</span>
            {dot}
          </li>
        );
      })}
    </ol>
  );
}
