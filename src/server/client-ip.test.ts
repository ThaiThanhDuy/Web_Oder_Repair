import { describe, expect, it } from "vitest";
import { getClientIp } from "./client-ip";

function headersWith(forwardedFor?: string): Headers {
  const headers = new Headers();
  if (forwardedFor !== undefined) {
    headers.set("X-Forwarded-For", forwardedFor);
  }
  return headers;
}

const CHAIN = "198.51.100.1, 203.0.113.7, 192.0.2.10";

describe("getClientIp", () => {
  it("ignores the header when no proxy is trusted", () => {
    expect(getClientIp(headersWith(CHAIN), 0)).toBeNull();
  });

  it.each([
    [1, "192.0.2.10"],
    [2, "203.0.113.7"],
    [3, "198.51.100.1"],
  ])("with %i hop(s) counts from the end: %s", (hops, expected) => {
    expect(getClientIp(headersWith(CHAIN), hops)).toBe(expected);
  });

  it.each([
    ["2001:db8::1", 1, "2001:db8::1"],
    ["::1, 192.0.2.10", 2, "::1"],
    ["::ffff:203.0.113.7", 1, "::ffff:203.0.113.7"],
  ])("accepts IPv6: %s", (header, hops, expected) => {
    expect(getClientIp(headersWith(header), hops)).toBe(expected);
  });

  it("returns null when the header is missing", () => {
    expect(getClientIp(headersWith(), 1)).toBeNull();
  });

  it("returns null when there are fewer entries than hops", () => {
    expect(getClientIp(headersWith("192.0.2.10"), 2)).toBeNull();
  });

  it.each([
    "",
    "unknown",
    "999.1.1.1",
    "192.0.2.10:443",
    "[2001:db8::1]",
    "192.0.2.10, not-an-ip",
    "192.0.2.10,",
  ])("returns null for an invalid trusted entry: %j", (header) => {
    expect(getClientIp(headersWith(header), 1)).toBeNull();
  });
});
