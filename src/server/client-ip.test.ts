import { describe, expect, it } from "vitest";
import { getClientIp, rateLimitIpKey } from "./client-ip";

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

  it("reads the single entry that Caddy sends", () => {
    expect(getClientIp(headersWith("203.0.113.5"), 1)).toBe("203.0.113.5");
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

describe("rateLimitIpKey", () => {
  it.each([
    ["203.0.113.5", "203.0.113.5"],
    ["::ffff:203.0.113.5", "203.0.113.5"],
    ["::ffff:cb00:7105", "203.0.113.5"],
    ["0:0:0:0:0:FFFF:CB00:7105", "203.0.113.5"],
    ["2001:0DB8:0000:0001:aaaa::1", "2001:db8:0:1::/64"],
    ["2001:db8:0:1::b", "2001:db8:0:1::/64"],
    ["2001:db8:0:1:2:3:4:5", "2001:db8:0:1::/64"],
    ["2001:db8::", "2001:db8:0:0::/64"],
    ["::", "0:0:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["64:ff9b::192.0.2.1", "64:ff9b:0:0::/64"],
    // Not IPv4-mapped: ffff is in the wrong group, or a group before it is set.
    ["::ffff:0:203.0.113.5", "0:0:0:0::/64"],
    ["1::ffff:203.0.113.5", "1:0:0:0::/64"],
  ])("maps %s to %s", (ip, key) => {
    expect(rateLimitIpKey(ip)).toBe(key);
  });
});
