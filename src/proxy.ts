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
  verifyToken,
} from "@/lib/access";

const PUBLIC_PATHS = new Set(["/unlock", "/api/unlock"]);

function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function proxy(req: NextRequest) {
  const url = req.nextUrl;
  const configured = getConfiguredKey();
  const secure = isSecureRequest(url);
  const path = url.pathname;

  // One-time URL: /?key=<APP_ACCESS_KEY>. Set the cookie, then strip the key.
  const key = url.searchParams.get("key");
  if (key !== null && req.method === "GET") {
    const clean = url.clone();
    clean.searchParams.delete("key");
    const id = clientId(req.headers);
    if (failureLimiter.isBlocked(id)) {
      return noStore(NextResponse.redirect(new URL("/unlock?e=rate", url), 303));
    }
    if (configured && checkKey(key, configured)) {
      failureLimiter.reset(id);
      if (clean.pathname === "/unlock") clean.pathname = "/";
      const res = NextResponse.redirect(clean, 303);
      res.cookies.set(ACCESS_COOKIE, makeToken(configured), cookieOptions(secure));
      return noStore(res);
    }
    failureLimiter.fail(id);
    return noStore(NextResponse.redirect(new URL("/unlock?e=1", url), 303));
  }

  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  const valid = verifyToken(token, configured);

  if (PUBLIC_PATHS.has(path)) {
    if (valid && path === "/unlock") return noStore(NextResponse.redirect(new URL("/", url), 303));
    return NextResponse.next();
  }

  if (!valid) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "locked" }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }
    const target = new URL("/unlock", url);
    const next = path + url.search;
    if (next !== "/") target.searchParams.set("next", next);
    return noStore(NextResponse.redirect(target, 303));
  }

  const res = NextResponse.next();
  // Slide the 400-day expiry forward on every page visit.
  if (req.method === "GET" && !path.startsWith("/api/") && token) {
    res.cookies.set(ACCESS_COOKIE, token, cookieOptions(secure));
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|favicon\\.svg|icons/|manifest\\.webmanifest|sw\\.js|robots\\.txt).*)",
  ],
};
