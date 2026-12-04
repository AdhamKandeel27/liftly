"use client";
import { runSync, type Cursor, type PullResponse } from "@/lib/sync/queue";
import { getMeta, requestPersistence, setMeta } from "./idb";
import { applyRemote, idbQueue, onLocalWrite, q } from "./store";

export type SyncState = "idle" | "syncing" | "offline" | "error" | "locked";

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSyncedAt: number | null;
  /** True once at least one pull has completed (or failed) since load. */
  ready: boolean;
}

let status: SyncStatus = { state: "idle", pending: 0, lastSyncedAt: null, ready: false };
const listeners = new Set<() => void>();

function set(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  for (const l of listeners) l();
}

export const syncStatus = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get: () => status,
};

async function refreshPending() {
  set({ pending: await q.pendingCount() });
}

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await refreshPending();
        set({ state: "offline", ready: true });
        break;
      }
      set({ state: "syncing" });
      const outcome = await runSync({
        queue: idbQueue,
        getCursor: async () => (await getMeta<Cursor>("cursor")) ?? {},
        setCursor: (c) => setMeta("cursor", c),
        applyRemote,
        post: async (body) => {
          const res = await fetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            cache: "no-store",
            credentials: "same-origin",
            signal: AbortSignal.timeout(25_000), // weak gym signal: give up, retry later
          });
          return { status: res.status, body: res.ok ? ((await res.json()) as PullResponse) : undefined };
        },
      });
      await refreshPending();
      if (outcome === "ok") set({ state: "idle", lastSyncedAt: Date.now(), ready: true });
      else if (outcome === "locked") set({ state: "locked", ready: true });
      else set({ state: navigator.onLine ? "error" : "offline", ready: true });
      if (outcome !== "ok") break;
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

let debounce: ReturnType<typeof setTimeout> | null = null;
function scheduleSoon(ms = 1200) {
  void refreshPending();
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), ms);
}

let started = false;
/** Start background sync: after writes, on reconnect, on focus, and every minute. */
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  onLocalWrite(() => scheduleSoon());
  window.addEventListener("online", () => void syncNow());
  window.addEventListener("offline", () => set({ state: "offline" }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
  setInterval(() => {
    if (document.visibilityState === "visible") void syncNow();
  }, 60_000);
  void requestPersistence();
  void syncNow();
  // Don't block first-run onboarding forever on a slow first pull.
  setTimeout(() => {
    if (!status.ready) set({ ready: true });
  }, 4000);
}
