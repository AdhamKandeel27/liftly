import { TABLES, type TableName } from "@/lib/types";

/**
 * Outbox of local changes waiting to be pushed. One entry per row (keyed by
 * table + id): a newer local edit of the same row replaces the older entry,
 * so the queue never grows beyond the number of rows changed while offline.
 */

export interface QueueEntry {
  key: string;
  table: TableName;
  row: Record<string, unknown> & { id: string; updated_at: string };
  seq: number;
}

export interface QueueStore {
  all(): Promise<QueueEntry[]>;
  get(key: string): Promise<QueueEntry | undefined>;
  put(entry: QueueEntry): Promise<void>;
  delete(key: string): Promise<void>;
}

export type Cursor = Partial<Record<TableName, string>>;

export interface PullResponse {
  rows: Partial<Record<TableName, Record<string, unknown>[]>>;
  cursor: Cursor;
  more: boolean;
  rejected?: number;
}

let counter = 0;
export function nextSeq(now = Date.now()): number {
  counter = (counter + 1) % 1000;
  return now * 1000 + counter;
}

export const queueKey = (table: TableName, id: string) => `${table}:${id}`;

export async function enqueue(store: QueueStore, table: TableName, row: QueueEntry["row"], seq = nextSeq()): Promise<void> {
  await store.put({ key: queueKey(table, row.id), table, row, seq });
}

/** Parents first (table order), then oldest first. */
export function selectBatch(entries: QueueEntry[], max = 400): QueueEntry[] {
  return [...entries]
    .sort((a, b) => TABLES.indexOf(a.table) - TABLES.indexOf(b.table) || a.seq - b.seq)
    .slice(0, max);
}

/**
 * Remove entries the server has accepted, unless the row was edited again
 * while the request was in flight (seq changed): that newer edit stays queued.
 */
export async function ack(store: QueueStore, sent: QueueEntry[]): Promise<void> {
  for (const e of sent) {
    const current = await store.get(e.key);
    if (current && current.seq === e.seq) await store.delete(e.key);
  }
}

export interface SyncDeps {
  queue: QueueStore;
  getCursor(): Promise<Cursor>;
  setCursor(c: Cursor): Promise<void>;
  applyRemote(table: TableName, rows: Record<string, unknown>[]): Promise<void>;
  post(body: { changes: { table: TableName; row: QueueEntry["row"] }[]; cursor: Cursor }): Promise<{ status: number; body?: PullResponse }>;
}

export type SyncOutcome = "ok" | "locked" | "error";

/** Push queued changes and pull remote ones, repeating until both are drained. */
export async function runSync(deps: SyncDeps, maxRounds = 20): Promise<SyncOutcome> {
  for (let round = 0; round < maxRounds; round++) {
    const pending = await deps.queue.all();
    const batch = selectBatch(pending);
    const cursor = await deps.getCursor();
    let res: Awaited<ReturnType<SyncDeps["post"]>>;
    try {
      res = await deps.post({ changes: batch.map((e) => ({ table: e.table, row: e.row })), cursor });
    } catch {
      return "error";
    }
    if (res.status === 401) return "locked";
    if (res.status < 200 || res.status >= 300 || !res.body) return "error";

    await ack(deps.queue, batch);
    for (const [table, rows] of Object.entries(res.body.rows) as [TableName, Record<string, unknown>[]][]) {
      if (rows?.length) await deps.applyRemote(table, rows);
    }
    await deps.setCursor({ ...cursor, ...res.body.cursor });

    const morePush = pending.length > batch.length;
    if (!res.body.more && !morePush) return "ok";
  }
  return "ok";
}

/** In-memory store (tests, and fallback when IndexedDB is unavailable). */
export class MemoryQueue implements QueueStore {
  map = new Map<string, QueueEntry>();
  async all() {
    return [...this.map.values()];
  }
  async get(key: string) {
    return this.map.get(key);
  }
  async put(e: QueueEntry) {
    this.map.set(e.key, structuredClone(e));
  }
  async delete(key: string) {
    this.map.delete(key);
  }
}
