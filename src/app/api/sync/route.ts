import { NextResponse, type NextRequest } from "next/server";
import { requireAccess } from "@/lib/server/guard";
import { db } from "@/lib/server/supabase";
import { filterWinners } from "@/lib/sync/lww";
import { isTable, sanitizeRow } from "@/lib/sync/schema";
import type { Cursor, PullResponse } from "@/lib/sync/queue";
import { TABLES, type TableName } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_CHANGES = 1000;
const PAGE = 500;
const CHUNK = 200;

type Row = Record<string, unknown> & { id: string; updated_at: string };

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function pushTable(table: TableName, rows: Row[]): Promise<void> {
  const supabase = db();
  const existing = new Map<string, string>();
  for (const part of chunks(rows.map((r) => r.id), CHUNK)) {
    const { data, error } = await supabase.from(table).select("id, updated_at").in("id", part);
    if (error) throw new Error(`read ${table}: ${error.message}`);
    for (const r of data ?? []) existing.set(String(r.id), String(r.updated_at));
  }
  const winners = filterWinners(rows, existing);
  for (const part of chunks(winners, CHUNK)) {
    const { error } = await supabase.from(table).upsert(part, { onConflict: "id" });
    if (error) throw new Error(`write ${table}: ${error.message}`);
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAccess();
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const { changes, cursor } = (body ?? {}) as { changes?: unknown; cursor?: unknown };
  if (!Array.isArray(changes) || changes.length > MAX_CHANGES) {
    return NextResponse.json({ error: "bad changes" }, { status: 400 });
  }

  // Validate and group incoming rows.
  const byTable = new Map<TableName, Row[]>();
  let rejected = 0;
  for (const c of changes as { table?: unknown; row?: unknown }[]) {
    if (!isTable(c?.table)) {
      rejected++;
      continue;
    }
    const row = sanitizeRow(c.table, c.row) as Row | null;
    if (!row) {
      rejected++;
      continue;
    }
    const list = byTable.get(c.table) ?? [];
    list.push(row);
    byTable.set(c.table, list);
  }

  try {
    for (const table of TABLES) {
      const rows = byTable.get(table);
      if (rows?.length) await pushTable(table, rows);
    }

    // Pull everything written since the client's per-table cursor.
    const inCursor: Cursor = typeof cursor === "object" && cursor !== null ? (cursor as Cursor) : {};
    const out: PullResponse = { rows: {}, cursor: {}, more: false, rejected };
    const supabase = db();
    for (const table of TABLES) {
      let q = supabase.from(table).select("*").order("synced_at", { ascending: true }).limit(PAGE);
      const since = inCursor[table];
      if (typeof since === "string" && !Number.isNaN(Date.parse(since))) q = q.gt("synced_at", since);
      const { data, error } = await q;
      if (error) throw new Error(`pull ${table}: ${error.message}`);
      const rows = data ?? [];
      if (rows.length === PAGE) out.more = true;
      const last = rows[rows.length - 1];
      if (last) out.cursor[table] = String(last.synced_at);
      out.rows[table] = rows.map(({ synced_at: _s, ...rest }) => rest);
    }
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Log the message only: never the request body or any secret.
    console.error("sync failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "sync failed" }, { status: 500 });
  }
}
