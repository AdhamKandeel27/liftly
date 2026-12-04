import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACCESS_COOKIE, verifyToken } from "@/lib/access";

/** Returns a 401 response when the access cookie is missing or wrong, else null. */
export async function requireAccess(): Promise<NextResponse | null> {
  const store = await cookies();
  if (verifyToken(store.get(ACCESS_COOKIE)?.value)) return null;
  return NextResponse.json({ error: "locked" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}
