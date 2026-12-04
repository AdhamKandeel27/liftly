import { describe, expect, it } from "vitest";
import { FailureLimiter, checkKey, makeToken, safeEqual, safeNext, verifyToken } from "@/lib/access";

const KEY = "correct-horse-battery-staple-0123456789";

describe("access key", () => {
  it("accepts the exact key and trims whitespace", () => {
    expect(checkKey(KEY, KEY)).toBe(true);
    expect(checkKey(`  ${KEY}\n`, KEY)).toBe(true);
  });

  it("rejects wrong, empty, non-string and oversized input", () => {
    expect(checkKey("nope", KEY)).toBe(false);
    expect(checkKey(KEY.slice(0, -1), KEY)).toBe(false);
    expect(checkKey("", KEY)).toBe(false);
    expect(checkKey(undefined, KEY)).toBe(false);
    expect(checkKey(123, KEY)).toBe(false);
    expect(checkKey("x".repeat(5000), KEY)).toBe(false);
  });

  it("fails closed when no key is configured", () => {
    expect(checkKey(KEY, null)).toBe(false);
    expect(verifyToken("anything", null)).toBe(false);
  });

  it("compares strings of different lengths safely", () => {
    expect(safeEqual("a", "abc")).toBe(false);
    expect(safeEqual("abc", "abc")).toBe(true);
  });

  it("cookie token is derived from the key, not the key itself", () => {
    const token = makeToken(KEY);
    expect(token).not.toContain(KEY);
    expect(verifyToken(token, KEY)).toBe(true);
    expect(verifyToken(token, KEY + "rotated")).toBe(false);
    expect(verifyToken(undefined, KEY)).toBe(false);
    expect(verifyToken("", KEY)).toBe(false);
  });

  it("only allows relative, non-API redirect targets", () => {
    expect(safeNext("/progress")).toBe("/progress");
    expect(safeNext("/workout?id=1")).toBe("/workout?id=1");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/api/sync")).toBe("/");
    expect(safeNext("/unlock")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("failure limiter", () => {
  it("blocks after max failures and unblocks after the window", () => {
    let now = 0;
    const lim = new FailureLimiter(3, 1000, () => now);
    expect(lim.isBlocked("ip")).toBe(false);
    lim.fail("ip");
    lim.fail("ip");
    expect(lim.isBlocked("ip")).toBe(false);
    lim.fail("ip");
    expect(lim.isBlocked("ip")).toBe(true);
    expect(lim.isBlocked("other")).toBe(false);
    now = 1000;
    expect(lim.isBlocked("ip")).toBe(false);
  });

  it("reset clears failures after a success", () => {
    const lim = new FailureLimiter(2, 1000, () => 0);
    lim.fail("ip");
    lim.reset("ip");
    lim.fail("ip");
    expect(lim.isBlocked("ip")).toBe(false);
  });
});
