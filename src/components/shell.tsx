"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLive, useSyncStatus } from "@/lib/client/hooks";
import { q } from "@/lib/client/store";
import { startSync, syncNow } from "@/lib/client/sync";
import { IconHistory, IconProgram, IconProgress, IconSettings, IconToday } from "./icons";
import { Onboarding } from "./onboarding";

export function applyTheme(theme: "dark" | "light") {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem("liftly-theme", theme);
  } catch {
    /* private mode */
  }
}

/** Starts background sync and registers the service worker once per page load. */
export function useAppBoot() {
  const settings = useLive(() => q.settings());
  const theme = settings && settings.updated_at !== new Date(0).toISOString() ? settings.theme : null;
  useEffect(() => {
    if (theme) applyTheme(theme); // follow the synced setting across devices
  }, [theme]);
  useEffect(() => {
    startSync();
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => reg.active?.postMessage({ type: "warm" }))
        .catch(() => {});
    }
  }, []);
}

const LABEL: Record<string, string> = {
  syncing: "Syncing",
  offline: "Offline",
  error: "Sync error",
  locked: "Locked",
};

export function SyncIndicator() {
  const s = useSyncStatus();
  let color = "bg-muted/60";
  let text = s.pending > 0 ? `${s.pending} to sync` : "Synced";
  if (s.state === "syncing") {
    color = "bg-accent animate-pulse";
    text = LABEL.syncing!;
  } else if (s.state === "offline") {
    color = "bg-muted";
    text = s.pending > 0 ? `Offline · ${s.pending} saved` : "Offline";
  } else if (s.state === "error") {
    color = "bg-danger";
    text = LABEL.error!;
  } else if (s.state === "locked") {
    color = "bg-danger";
    text = "Locked: re-enter key";
  } else if (s.pending === 0 && s.lastSyncedAt) {
    color = "bg-emerald-400/80";
  }

  if (s.state === "locked") {
    return (
      <a href="/unlock" className="flex min-h-12 items-center gap-2 px-2 text-xs text-danger" aria-live="polite">
        <span className={`h-2 w-2 shrink-0 rounded-full ${color}`} />
        <span className="whitespace-nowrap max-[359px]:sr-only">{text}</span>
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      className="flex min-h-12 items-center gap-2 px-2 text-xs text-muted"
      aria-live="polite"
      aria-label={`Sync status: ${text}. Tap to sync now.`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${color}`} />
      <span className="whitespace-nowrap max-[359px]:sr-only" aria-hidden>
        {text}
      </span>
    </button>
  );
}

const TABS = [
  { href: "/", label: "Today", Icon: IconToday },
  { href: "/history", label: "History", Icon: IconHistory },
  { href: "/progress", label: "Progress", Icon: IconProgress },
  { href: "/program", label: "Program", Icon: IconProgram },
];

export function TabShell({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  useAppBoot();
  const path = usePathname();
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <header className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur">
        <div className="flex items-center justify-between px-4">
          <h1 className="min-w-0 truncate py-3 text-xl font-semibold tracking-tight">{title}</h1>
          <div className="flex shrink-0 items-center">
            {right}
            <SyncIndicator />
            <Link href="/settings" className="btn-icon text-muted" aria-label="Settings">
              <IconSettings size={22} />
            </Link>
          </div>
        </div>
      </header>
      <main className="flex-1 px-4 pb-28">{children}</main>
      <nav
        aria-label="Main"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4">
          {TABS.map(({ href, label, Icon }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                    active ? "text-accent-text" : "text-muted"
                  }`}
                >
                  <Icon size={22} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <Onboarding />
    </div>
  );
}

export function Card({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card p-4 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  sub,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  sub?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
    >
      <span>
        <span className="block text-[15px]">{label}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
      <span
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-accent" : "bg-surface-2 ring-1 ring-line"
        }`}
      >
        <span
          className={`absolute h-5 w-5 rounded-full shadow transition-transform duration-150 ${
            checked ? "translate-x-6 bg-accent-ink" : "translate-x-1 bg-muted"
          }`}
        />
      </span>
    </button>
  );
}

/** Bottom sheet dialog. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="animate-sheet pb-safe relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-line bg-surface">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-surface px-5 pt-3 pb-2">
          <div className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line" aria-hidden />
          <h2 className="pt-3 text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="btn-icon -mr-2 text-muted" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="px-5 pb-6">{children}</div>
      </div>
    </div>
  );
}
