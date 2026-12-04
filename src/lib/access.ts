import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Access-key gate. The cookie never contains the key itself: it holds an
 * HMAC derived from it, so rotating APP_ACCESS_KEY invalidates every cookie.
 */

export const ACCESS_COOKIE = "showup_access";
export const COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // 400 days, the browser maximum
const TOKEN_CONTEXT = "showup-access-v1";
const MIN_KEY_LENGTH = 16;

function sha256(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

/** Constant-time string comparison (hashing first makes lengths equal). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

export function getConfiguredKey(): string | null {
  const key = process.env.APP_ACCESS_KEY;
  if (!key || key.length < MIN_KEY_LENGTH) return null;
  return key;
}

/** True when `input` matches the configured key. Fails closed if no key is set. */
export function checkKey(input: unknown, configured: string | null = getConfiguredKey()): boolean {
  if (!configured || typeof input !== "string" || input.length === 0 || input.length > 1024) return false;
  return safeEqual(input.trim(), configured);
}

export function makeToken(configured: string): string {
  return createHmac("sha256", configured).update(TOKEN_CONTEXT).digest("base64url");
}

export function verifyToken(token: string | undefined | null, configured: string | null = getConfiguredKey()): boolean {
  if (!configured || !token) return false;
  return safeEqual(token, makeToken(configured));
}

export function cookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  };
}

/** Only allow same-site relative redirect targets (prevents open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/unlock") || next.startsWith("/api/")) return "/";
  return next;
}

/**
 * Simple fixed-window limiter for failed attempts, per client identifier.
 * In-memory, so on serverless it is per instance: good enough as a speed bump
 * on top of a long random key.
 */
export class FailureLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  isBlocked(id: string): boolean {
    const h = this.hits.get(id);
    if (!h) return false;
    if (this.now() >= h.resetAt) {
      this.hits.delete(id);
      return false;
    }
    return h.count >= this.max;
  }

  fail(id: string): void {
    const t = this.now();
    const h = this.hits.get(id);
    if (!h || t >= h.resetAt) this.hits.set(id, { count: 1, resetAt: t + this.windowMs });
    else h.count++;
    if (this.hits.size > 5000) this.prune();
  }

  reset(id: string): void {
    this.hits.delete(id);
  }

  private prune(): void {
    const t = this.now();
    for (const [k, v] of this.hits) if (t >= v.resetAt) this.hits.delete(k);
  }
}

export const failureLimiter = new FailureLimiter();

export function clientId(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  return (fwd?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown").slice(0, 64);
}

export function isSecureRequest(url: URL): boolean {
  return url.protocol === "https:" || process.env.NODE_ENV === "production";
}
