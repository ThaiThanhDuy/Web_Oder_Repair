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
