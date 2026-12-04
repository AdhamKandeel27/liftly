"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDate } from "@/lib/dates";

const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="0" vertical={false} />;
const tooltipStyle = {
  contentStyle: { background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--text)", fontSize: 13 },
  labelStyle: { color: "var(--muted)" },
  cursor: { stroke: "var(--muted)", strokeWidth: 1 },
};
const shortDate = (d: string) => formatDate(d, { day: "numeric", month: "short" });

export function ExerciseChart({ data, unit }: { data: { date: string; value: number }[]; unit: string }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
        {grid}
        <XAxis dataKey="date" tickFormatter={shortDate} {...axis} minTickGap={24} />
        <YAxis {...axis} domain={["dataMin - 5", "dataMax + 5"]} allowDecimals={false} />
        <Tooltip {...tooltipStyle} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${v} ${unit}`, ""]} separator="" />
        <Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot={{ r: 4, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export interface WeightRow {
  date: string;
  weight?: number;
  avg?: number;
  trend?: number;
}

export function WeightChart({ data }: { data: WeightRow[] }) {
  return (
    <>
      <ResponsiveContainer width="100%" height={210}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          {grid}
          <XAxis dataKey="date" tickFormatter={shortDate} {...axis} minTickGap={24} />
          <YAxis {...axis} domain={["dataMin - 1", "dataMax + 1"]} allowDecimals={false} />
          <Tooltip
            {...tooltipStyle}
            labelFormatter={(d) => shortDate(String(d))}
            formatter={(v, name) => [`${v} kg`, name === "weight" ? "Weigh-in" : name === "avg" ? "7-day avg" : "Trend"]}
          />
          <Line dataKey="weight" stroke="none" dot={{ r: 3.5, fill: "var(--muted)", stroke: "var(--surface)", strokeWidth: 1.5 }} activeDot={{ r: 5 }} isAnimationActive={false} />
          <Line type="monotone" dataKey="avg" stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
          <Line dataKey="trend" stroke="var(--text)" strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-muted" /> Weigh-in
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-accent" /> 7-day average
        </li>
        <li className="flex items-center gap-1.5">
          <span className="w-4 border-t-[1.5px] border-dashed border-text/60" /> Trend
        </li>
      </ul>
    </>
  );
}

export function WeeklyBars({ data, target }: { data: { weekStart: string; count: number }[]; target: number }) {
  return (
    <ResponsiveContainer width="100%" height={160}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }} barCategoryGap="25%">
        {grid}
        <XAxis dataKey="weekStart" tickFormatter={shortDate} {...axis} minTickGap={16} />
        <YAxis {...axis} domain={[0, target]} ticks={[0, 2, target]} />
        <ReferenceLine y={target} stroke="var(--muted)" strokeDasharray="4 4" />
        <Tooltip
          {...tooltipStyle}
          cursor={{ fill: "var(--surface-2)" }}
          labelFormatter={(d) => `Week of ${shortDate(String(d))}`}
          formatter={(v) => [`${v} of ${target} sessions`, ""]}
          separator=""
        />
        <Bar dataKey="count" fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
