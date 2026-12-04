"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { DEFAULT_INCREMENTS, type ExerciseType } from "@/data/program";
import { IconBack } from "@/components/icons";
import { Card, SyncIndicator, Toggle, applyTheme, useAppBoot } from "@/components/shell";
import { Stepper } from "@/components/stepper";
import { useLive, useToday } from "@/lib/client/hooks";
import { exportAll, importAll, q, resetAll, save } from "@/lib/client/store";
import { syncNow } from "@/lib/client/sync";
import { formatDate, programWeek } from "@/lib/dates";
import type { UserSettings } from "@/lib/types";

const TYPES: { type: ExerciseType; label: string }[] = [
  { type: "dumbbell", label: "Dumbbells" },
  { type: "cable", label: "Cables" },
  { type: "machine", label: "Machines & leg press" },
];

export default function SettingsPage() {
  useAppBoot();
  const settings = useLive(() => q.settings());
  const today = useToday();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState("");

  if (!settings) return null;
  const update = (patch: Partial<UserSettings>) => void save("user_settings", { ...settings, ...patch });

  const setTheme = (light: boolean) => {
    const theme = light ? "light" : "dark";
    applyTheme(theme);
    update({ theme });
  };

  const doExport = async () => {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `liftly-export-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const doImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const n = await importAll(JSON.parse(await f.text()));
      setMsg(`Imported ${n} rows. Syncing…`);
      void syncNow();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Import failed.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const week = programWeek(settings.start_date, today);

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <header className="pt-safe sticky top-0 z-20 flex items-center gap-1 bg-bg/95 px-2 backdrop-blur">
        <Link href="/" className="btn-icon" aria-label="Back to Today">
          <IconBack size={22} />
        </Link>
        <h1 className="flex-1 py-3 text-xl font-semibold">Settings</h1>
        <SyncIndicator />
      </header>
      <main className="space-y-4 px-4 pt-2 pb-16">
        <Card className="space-y-4">
          <label className="block">
            <span className="label">Program start date</span>
            <input type="date" value={settings.start_date ?? ""} onChange={(e) => e.target.value && update({ start_date: e.target.value })} className="field mt-2 w-full text-base" />
            <span className="mt-1 block text-xs text-muted">
              {settings.start_date ? `${formatDate(settings.start_date)} · ${week > 0 ? `now in week ${week}` : "not started yet"}` : "Not set"}
            </span>
          </label>
          <div>
            <span className="label">Starting body weight</span>
            <div className="mt-2">
              <Stepper label="Starting body weight" value={settings.body_weight} onChange={(v) => v && update({ body_weight: v })} step={0.5} decimal unit="kg" />
            </div>
          </div>
          <div>
            <span className="label">Height</span>
            <div className="mt-2">
              <Stepper label="Height" value={settings.height_cm} onChange={(v) => v && update({ height_cm: v })} step={1} unit="cm" />
            </div>
          </div>
          <div className="flex min-h-12 items-center justify-between">
            <span>Units</span>
            <span className="text-muted">kg</span>
          </div>
        </Card>

        <Card>
          <h2 className="label">Default weight increments</h2>
          <p className="mt-1 text-xs text-muted">Used by the progression hint. Per-exercise overrides live in program.ts.</p>
          <div className="mt-3 space-y-3">
            {TYPES.map(({ type, label }) => (
              <div key={type} className="flex flex-col gap-1.5 min-[400px]:flex-row min-[400px]:items-center min-[400px]:gap-3">
                <span className="min-w-0 flex-1 text-[15px]">{label}</span>
                <div className="min-[400px]:w-44">
                  <Stepper
                    label={`${label} increment`}
                    value={settings.increments[type] ?? DEFAULT_INCREMENTS[type]}
                    onChange={(v) => v && update({ increments: { ...settings.increments, [type]: v } })}
                    step={0.5}
                    min={0.5}
                    decimal
                    unit="kg"
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="py-2">
          <Toggle label="Light mode" checked={settings.theme === "light"} onChange={setTheme} />
        </Card>

        <Card className="space-y-2">
          <h2 className="label">Data</h2>
          <button type="button" className="btn-ghost w-full" onClick={() => void doExport()}>
            Export as JSON
          </button>
          <button type="button" className="btn-ghost w-full" onClick={() => fileRef.current?.click()}>
            Import from JSON
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void doImport(e.target.files?.[0])} />
          {msg && (
            <p role="status" className="text-sm text-muted">
              {msg}
            </p>
          )}
        </Card>

        <Card className="space-y-2 border-danger/40">
          <h2 className="label text-danger">Reset</h2>
          <p className="text-sm text-muted">Deletes all workouts, body metrics, habits and settings on every device. Exercise images are kept. Export first.</p>
          <label className="block">
            <span className="text-sm">
              Type <strong>RESET</strong> to confirm
            </span>
            <input value={confirmReset} onChange={(e) => setConfirmReset(e.target.value)} className="field mt-2 w-full text-base" autoCapitalize="characters" />
          </label>
          <button
            type="button"
            className="btn w-full bg-danger text-white"
            disabled={confirmReset !== "RESET"}
            onClick={async () => {
              await resetAll();
              setConfirmReset("");
              setMsg("Everything was reset.");
              void syncNow();
            }}
          >
            Reset all data
          </button>
        </Card>
      </main>
    </div>
  );
}
