"use client";
import { useEffect, useId, useRef, useState } from "react";
import { IconMinus, IconPlus } from "./icons";

function fmt(v: number | null): string {
  if (v === null || Number.isNaN(v)) return "";
  return String(Math.round(v * 100) / 100);
}

/**
 * Number field with large -/+ buttons. Layout, left to right:
 *   [ - ]  CAPTION        [ + ]
 *          40.5 kg
 * The caption names the field, the unit sits right after the number, and an
 * empty field shows a muted placeholder (never a dash that looks like minus).
 * Typing is optional; inputMode brings up the numeric keypad on phones.
 */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  decimal = false,
  label,
  caption,
  unit,
  placeholder = "0",
  size = "md",
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  decimal?: boolean;
  /** Accessible name, e.g. "Set 1 weight". */
  label: string;
  /** Visible field name above the number, e.g. "Weight". */
  caption?: string;
  /** Unit shown after the number, e.g. "kg". */
  unit?: string;
  placeholder?: string;
  size?: "md" | "lg";
}) {
  const id = useId();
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
    const cleaned = t.replace(",", ".").trim();
    if (cleaned === "") return onChange(null);
    const n = Number(cleaned);
    if (Number.isFinite(n)) onChange(clamp(decimal ? n : Math.round(n)));
    else setText(fmt(value));
  };

  // Keep only digits (and one decimal separator) while typing.
  const sanitize = (t: string) => {
    const s = decimal ? t.replace(/[^0-9.,]/g, "").replace(/([.,].*)[.,]/g, "$1") : t.replace(/[^0-9]/g, "");
    return s.slice(0, 7);
  };

  const lg = size === "lg";
  const chars = Math.max(1, (text || placeholder).length);
  const atMin = (value ?? 0) <= min && value !== null;

  return (
    <div className={`flex ${lg ? "h-16" : "h-14"} items-stretch overflow-hidden rounded-2xl border border-line bg-surface-2 focus-within:border-accent`}>
      <button
        type="button"
        className="btn-icon w-12 shrink-0 rounded-none text-muted active:bg-line disabled:opacity-40"
        aria-label={`Decrease ${label}`}
        onClick={() => bump(-step)}
        disabled={atMin}
      >
        <IconMinus size={20} />
      </button>
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-text flex-col items-center justify-center">
        {caption && <span className="mb-0.5 text-[10px] leading-none font-semibold tracking-wider text-muted uppercase">{caption}</span>}
        <span className="flex max-w-full items-baseline justify-center gap-1">
          <input
            id={id}
            type="text"
            inputMode={decimal ? "decimal" : "numeric"}
            enterKeyHint="done"
            autoComplete="off"
            aria-label={label}
            value={text}
            placeholder={placeholder}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setText(sanitize(e.target.value))}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            style={{ width: `${chars + 0.4}ch` }}
            className={`num min-w-0 bg-transparent p-0 text-center leading-none font-semibold outline-none placeholder:text-muted/50 ${lg ? "text-[28px]" : "text-xl"}`}
          />
          {unit && <span className={`shrink-0 text-muted ${lg ? "text-sm" : "text-xs"}`}>{unit}</span>}
        </span>
      </label>
      <button type="button" className="btn-icon w-12 shrink-0 rounded-none text-muted active:bg-line" aria-label={`Increase ${label}`} onClick={() => bump(step)}>
        <IconPlus size={20} />
      </button>
    </div>
  );
}
