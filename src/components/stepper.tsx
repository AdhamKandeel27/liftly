"use client";
import { useEffect, useRef, useState } from "react";
import { IconMinus, IconPlus } from "./icons";

function fmt(v: number | null): string {
  if (v === null || Number.isNaN(v)) return "";
  return String(Math.round(v * 100) / 100);
}

/**
 * Number input with large +/- buttons. Typing is optional: steppers cover the
 * common case. Uses inputMode so the phone shows a numeric keypad.
 */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  decimal = false,
  label,
  suffix,
  size = "md",
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  decimal?: boolean;
  label: string;
  suffix?: string;
  size?: "md" | "lg";
}) {
  const [text, setText] = useState(fmt(value));
  // Latest value, so rapid taps accumulate before the saved value re-renders.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
    setText(fmt(value));
  }, [value]);

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 100) / 100));
  const bump = (d: number) => {
    const v = clamp((latest.current ?? 0) + d);
    latest.current = v;
    setText(fmt(v));
    onChange(v);
  };

  const commit = (t: string) => {
    const n = Number(t.replace(",", "."));
    if (t.trim() === "") onChange(null);
    else if (Number.isFinite(n)) onChange(clamp(decimal ? n : Math.round(n)));
    else setText(fmt(value));
  };

  const h = size === "lg" ? "h-14" : "h-12";
  return (
    <div className={`flex ${h} items-stretch overflow-hidden rounded-2xl border border-line bg-surface-2`}>
      <button type="button" className="btn-icon w-12 shrink-0 rounded-none text-muted active:bg-line" aria-label={`Decrease ${label}`} onClick={() => bump(-step)}>
        <IconMinus size={20} />
      </button>
      <label className="relative flex min-w-0 flex-1 items-center justify-center">
        <span className="sr-only">{label}</span>
        <input
          type="text"
          inputMode={decimal ? "decimal" : "numeric"}
          pattern={decimal ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
          enterKeyHint="done"
          value={text}
          placeholder="–"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          className={`num w-full min-w-0 bg-transparent text-center font-semibold outline-none ${size === "lg" ? "text-2xl" : "text-xl"}`}
        />
        {suffix && <span className="pointer-events-none absolute right-1.5 bottom-1 text-[10px] text-muted">{suffix}</span>}
      </label>
      <button type="button" className="btn-icon w-12 shrink-0 rounded-none text-muted active:bg-line" aria-label={`Increase ${label}`} onClick={() => bump(step)}>
        <IconPlus size={20} />
      </button>
    </div>
  );
}
