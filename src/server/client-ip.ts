import "server-only";
import { isIP } from "node:net";

/**
 * Client IP from `X-Forwarded-For`, or null when unknown. Each trusted proxy
 * appends its peer address, so the client is `trustedHops` entries from the
 * end; anything further left is client-supplied. With no trusted proxy the
 * whole header is untrusted. Never log the result.
 */
export function getClientIp(
  headers: { get(name: string): string | null },
  trustedHops: number,
): string | null {
  if (trustedHops < 1) return null;

  // Empty entries are kept: dropping them would shift the positions.
  const entries = headers.get("x-forwarded-for")?.split(",") ?? [];
  const entry = entries[entries.length - trustedHops]?.trim();
  return entry !== undefined && isIP(entry) !== 0 ? entry : null;
}

/** The 8 groups of an IPv6 address (no zone id) that passed isIP(). */
function toHextets(address: string): number[] {
  // A trailing dotted quad stands for the last two groups.
  const hexOnly = address.replace(
    /(\d+)\.(\d+)\.(\d+)\.(\d+)$/,
    (_quad, a: string, b: string, c: string, d: string) =>
      [Number(a) * 256 + Number(b), Number(c) * 256 + Number(d)]
        .map((group) => group.toString(16))
        .join(":"),
  );
  const [head = "", tail] = hexOnly.split("::");
  const parse = (part: string) =>
    part === "" ? [] : part.split(":").map((group) => parseInt(group, 16));
  const left = parse(head);
  if (tail === undefined) return left;
  const right = parse(tail);
  const zeros = new Array<number>(8 - left.length - right.length).fill(0);
  return [...left, ...zeros, ...right];
}

/**
 * Rate-limit key for an IP that passed isIP(). One IPv6 host usually owns a
 * whole /64, so IPv6 is limited per /64; an IPv4-mapped address counts as its
 * IPv4. A zone id is ignored. Never log the result.
 */
export function rateLimitIpKey(ip: string): string {
  const [address = ip] = ip.split("%");
  if (isIP(address) !== 6) return ip;

  const groups = toHextets(address);
  const isMappedIPv4 =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (isMappedIPv4) {
    return groups
      .slice(6)
      .flatMap((group) => [group >> 8, group & 0xff])
      .join(".");
  }
  const prefix = groups.slice(0, 4).map((group) => group.toString(16));
  return `${prefix.join(":")}::/64`;
}
