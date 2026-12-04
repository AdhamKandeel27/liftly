/** Last-write-wins helpers shared by the client and the server. */

export interface Versioned {
  id: string;
  updated_at: string;
}

export function ts(v: string | null | undefined): number {
  if (!v) return -Infinity;
  const n = Date.parse(v);
  return Number.isNaN(n) ? -Infinity : n;
}

/** True if `incoming` should replace `current` (ties go to incoming: idempotent). */
export function wins(incoming: Versioned, current: Versioned | undefined | null): boolean {
  if (!current) return true;
  return ts(incoming.updated_at) >= ts(current.updated_at);
}

/** Keep only incoming rows that are at least as new as what is stored. */
export function filterWinners<T extends Versioned>(incoming: T[], existing: Map<string, string>): T[] {
  // Collapse duplicates in the batch first: newest per id.
  const newest = new Map<string, T>();
  for (const row of incoming) {
    const prev = newest.get(row.id);
    if (!prev || ts(row.updated_at) >= ts(prev.updated_at)) newest.set(row.id, row);
  }
  return [...newest.values()].filter((row) => {
    const cur = existing.get(row.id);
    return cur === undefined || ts(row.updated_at) >= ts(cur);
  });
}
