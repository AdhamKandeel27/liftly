import { describe, expect, it } from "vitest";
import { filterWinners, wins } from "@/lib/sync/lww";
import { MemoryQueue, ack, enqueue, runSync, selectBatch, type Cursor, type SyncDeps } from "@/lib/sync/queue";
import { sanitizeRow } from "@/lib/sync/schema";
import type { TableName } from "@/lib/types";

const t = (s: number) => new Date(Date.UTC(2026, 11, 4, 10, 0, s)).toISOString();
const UUID = "3f1c2b8e-9a4d-4c3e-8f2a-1b2c3d4e5f60";

describe("last-write-wins", () => {
  it("newer or equal incoming wins", () => {
    expect(wins({ id: "a", updated_at: t(2) }, { id: "a", updated_at: t(1) })).toBe(true);
    expect(wins({ id: "a", updated_at: t(1) }, { id: "a", updated_at: t(1) })).toBe(true);
    expect(wins({ id: "a", updated_at: t(0) }, { id: "a", updated_at: t(1) })).toBe(false);
    expect(wins({ id: "a", updated_at: t(0) }, undefined)).toBe(true);
  });

  it("compares instants, not strings (Postgres formats differ)", () => {
    expect(wins({ id: "a", updated_at: "2026-12-04T10:00:01.000Z" }, { id: "a", updated_at: "2026-12-04T12:00:00.5+02:00" })).toBe(true);
  });

  it("filters a batch against stored versions and dedupes per id", () => {
    const existing = new Map([["a", t(5)], ["b", t(1)]]);
    const res = filterWinners(
      [
        { id: "a", updated_at: t(3) }, // older than stored -> dropped
        { id: "b", updated_at: t(2) },
        { id: "b", updated_at: t(4) }, // newest b
        { id: "c", updated_at: t(0) }, // new row
      ],
      existing,
    );
    expect(res).toEqual([
      { id: "b", updated_at: t(4) },
      { id: "c", updated_at: t(0) },
    ]);
  });
});

describe("row validation", () => {
  it("keeps known columns and drops unknown ones", () => {
    const row = sanitizeRow("body_metrics", { id: "2026-12-04", date: "2026-12-04", weight: 104.2, updated_at: t(0), deleted: false, evil: "x" });
    expect(row).toEqual({ id: "2026-12-04", date: "2026-12-04", weight: 104.2, waist: null, updated_at: t(0), deleted: false });
  });
  it("rejects rows with invalid or missing required values", () => {
    expect(sanitizeRow("body_metrics", { id: "x", date: "not a date", updated_at: t(0), deleted: false })).toBeNull();
    expect(sanitizeRow("set_logs", { id: "not-a-uuid" })).toBeNull();
    expect(sanitizeRow("body_metrics", null)).toBeNull();
  });
});

describe("sync queue", () => {
  const row = (id: string, s: number) => ({ id, updated_at: t(s), date: "2026-12-04", deleted: false });

  it("coalesces edits of the same row", async () => {
    const q = new MemoryQueue();
    await enqueue(q, "body_metrics", row("d1", 1), 1);
    await enqueue(q, "body_metrics", row("d1", 2), 2);
    await enqueue(q, "daily_habits", row("d1", 3), 3);
    const all = await q.all();
    expect(all).toHaveLength(2);
    expect(all.find((e) => e.table === "body_metrics")!.row.updated_at).toBe(t(2));
  });

  it("batches parents before children, oldest first", () => {
    const batch = selectBatch([
      { key: "s", table: "set_logs", row: row("x", 0), seq: 1 },
      { key: "w2", table: "workout_sessions", row: row("w2", 0), seq: 3 },
      { key: "w1", table: "workout_sessions", row: row("w1", 0), seq: 2 },
    ]);
    expect(batch.map((e) => e.key)).toEqual(["w1", "w2", "s"]);
  });

  it("ack keeps entries edited while the request was in flight", async () => {
    const q = new MemoryQueue();
    await enqueue(q, "body_metrics", row("a", 1), 1);
    await enqueue(q, "body_metrics", row("b", 1), 2);
    const sent = await q.all();
    await enqueue(q, "body_metrics", row("b", 2), 3); // edited mid-flight
    await ack(q, sent);
    const left = await q.all();
    expect(left.map((e) => e.row.id)).toEqual(["b"]);
    expect(left[0]!.row.updated_at).toBe(t(2));
  });

  function harness(responses: Array<{ status: number; body?: unknown } | Error>) {
    const q = new MemoryQueue();
    let cursor: Cursor = {};
    const applied: Array<[TableName, unknown[]]> = [];
    const posts: unknown[] = [];
    const deps: SyncDeps = {
      queue: q,
      getCursor: async () => cursor,
      setCursor: async (c) => {
        cursor = c;
      },
      applyRemote: async (table, rows) => {
        applied.push([table, rows]);
      },
      post: async (body) => {
        posts.push(structuredClone(body));
        const r = responses.shift();
        if (!r || r instanceof Error) throw r ?? new Error("no response");
        return r as { status: number; body?: never };
      },
    };
    return { q, deps, applied, posts, cursor: () => cursor };
  }

  it("pushes, acks, applies remote rows and advances the cursor", async () => {
    const h = harness([
      { status: 200, body: { rows: { body_metrics: [row("r", 9)] }, cursor: { body_metrics: "c1" }, more: false } },
    ]);
    await enqueue(h.q, "body_metrics", row("a", 1));
    expect(await runSync(h.deps)).toBe("ok");
    expect(await h.q.all()).toHaveLength(0);
    expect(h.applied).toEqual([["body_metrics", [row("r", 9)]]]);
    expect(h.cursor()).toEqual({ body_metrics: "c1" });
  });

  it("keeps the queue when offline or on server errors", async () => {
    const h = harness([new Error("offline")]);
    await enqueue(h.q, "body_metrics", row("a", 1));
    expect(await runSync(h.deps)).toBe("error");
    expect(await h.q.all()).toHaveLength(1);

    const h2 = harness([{ status: 500 }]);
    await enqueue(h2.q, "body_metrics", row("a", 1));
    expect(await runSync(h2.deps)).toBe("error");
    expect(await h2.q.all()).toHaveLength(1);
  });

  it("reports locked on 401 without dropping data", async () => {
    const h = harness([{ status: 401 }]);
    await enqueue(h.q, "body_metrics", row("a", 1));
    expect(await runSync(h.deps)).toBe("locked");
    expect(await h.q.all()).toHaveLength(1);
  });

  it("keeps pulling while the server says there is more", async () => {
    const h = harness([
      { status: 200, body: { rows: { set_logs: [row(UUID, 1)] }, cursor: { set_logs: "c1" }, more: true } },
      { status: 200, body: { rows: {}, cursor: {}, more: false } },
    ]);
    expect(await runSync(h.deps)).toBe("ok");
    expect(h.posts).toHaveLength(2);
    expect((h.posts[1] as { cursor: Cursor }).cursor).toEqual({ set_logs: "c1" });
  });
});
