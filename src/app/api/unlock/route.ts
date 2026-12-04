import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  checkKey,
  clientId,
  cookieOptions,
  failureLimiter,
  getConfiguredKey,
  isSecureRequest,
  makeToken,
  safeNext,
} from "@/lib/access";

export const dynamic = "force-dynamic";

function redirect(to: string, base: URL): NextResponse {
  const res = NextResponse.redirect(new URL(to, base), 303);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function POST(req: NextRequest) {
  const url = req.nextUrl;
  const id = clientId(req.headers);
  let key: unknown = null;
  let next = "/";
  try {
    const form = await req.formData();
    key = form.get("key");
    next = safeNext(String(form.get("next") ?? "/"));
  } catch {
    // fall through as a failed attempt
  }
  const nextParam = next !== "/" ? `&next=${encodeURIComponent(next)}` : "";

  if (failureLimiter.isBlocked(id)) return redirect(`/unlock?e=rate${nextParam}`, url);

  const configured = getConfiguredKey();
  if (!configured) return redirect(`/unlock?e=config${nextParam}`, url);

  if (!checkKey(key, configured)) {
    failureLimiter.fail(id);
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return redirect(`/unlock?e=1${nextParam}`, url);
  }

  failureLimiter.reset(id);
  const res = redirect(next, url);
  res.cookies.set(ACCESS_COOKIE, makeToken(configured), cookieOptions(isSecureRequest(url)));
  return res;
}
