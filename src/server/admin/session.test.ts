import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  hashSessionToken,
  isWellFormedToken,
  newSessionToken,
  SESSION_ABSOLUTE_DAYS,
  SESSION_IDLE_DAYS,
  SESSION_TOUCH_MINUTES,
  sessionCookie,
} from "./session";

describe("session lifetimes", () => {
  it("is 30 days absolute, 7 days idle, touched hourly", () => {
    expect(SESSION_ABSOLUTE_DAYS).toBe(30);
    expect(SESSION_IDLE_DAYS).toBe(7);
    expect(SESSION_TOUCH_MINUTES).toBe(60);
  });
});

describe("newSessionToken", () => {
  it("is 32 random bytes as 43 base64url characters", () => {
    const token = newSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("differs on every call", () => {
    const tokens = new Set(Array.from({ length: 100 }, newSessionToken));

    expect(tokens.size).toBe(100);
  });
});

describe("hashSessionToken", () => {
  it("is the SHA-256 hex of the token", () => {
    const token = newSessionToken();
    const hash = hashSessionToken(token);

    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    // Fixed vector: SHA-256("abc").
    expect(hashSessionToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("isWellFormedToken", () => {
  it("accepts a generated token", () => {
    expect(isWellFormedToken(newSessionToken())).toBe(true);
    expect(isWellFormedToken(`-_${"a".repeat(41)}`)).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["too short", "a".repeat(42)],
    ["too long", "a".repeat(44)],
    ["standard base64 plus", `+${"a".repeat(42)}`],
    ["standard base64 slash", `/${"a".repeat(42)}`],
    ["padding", `${"a".repeat(42)}=`],
    ["space", ` ${"a".repeat(42)}`],
    ["trailing newline", `${"a".repeat(43)}\n`],
  ])("rejects %s", (_name, value) => {
    expect(isWellFormedToken(value)).toBe(false);
  });
});

describe("sessionCookie", () => {
  it("uses a __Host- Secure cookie in production", () => {
    expect(sessionCookie("production")).toEqual({
      name: "__Host-admin_session",
      options: {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: 2_592_000,
      },
    });
  });

  it.each(["development", "test"])("drops Secure in %s", (nodeEnv) => {
    expect(sessionCookie(nodeEnv)).toEqual({
      name: "admin_session",
      options: {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        path: "/",
        maxAge: 2_592_000,
      },
    });
  });
});
