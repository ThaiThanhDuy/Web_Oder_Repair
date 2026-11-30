import "server-only";
import { createHash } from "node:crypto";
import {
  argon2Available,
  parseAdminHash,
  type ParsedAdminHash,
} from "./password";

// Deliberately not part of getServerEnv(): that schema is all-or-nothing, and a
// bad admin value must disable the admin only, never booking or health.

export type AdminConfig =
  | {
      configured: true;
      username: string;
      hash: ParsedAdminHash;
      credentialTag: string;
    }
  | { configured: false };

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

/** Sessions carry this tag, so changing either credential revokes them all. */
function credentialTagFor(username: string, storedHash: string): string {
  return createHash("sha256")
    .update(`${username}\n${storedHash}`)
    .digest("hex")
    .slice(0, 32);
}

/** Pure. `invalid` lists variable names (or "argon2") only, never values. */
export function parseAdminConfig(
  source: Record<string, string | undefined>,
  opts: { argon2Available?: boolean } = {},
): { config: AdminConfig; invalid: string[] } {
  const invalid: string[] = [];

  const username = (source.ADMIN_USERNAME ?? "")
    .normalize("NFC")
    .trim()
    .toLowerCase();
  if (!USERNAME_PATTERN.test(username)) invalid.push("ADMIN_USERNAME");

  const storedHash = source.ADMIN_PASSWORD_HASH ?? "";
  const hash = parseAdminHash(storedHash);
  if (!hash) invalid.push("ADMIN_PASSWORD_HASH");

  if (!(opts.argon2Available ?? argon2Available())) invalid.push("argon2");

  if (!hash || invalid.length > 0) {
    return { config: { configured: false }, invalid };
  }
  return {
    config: {
      configured: true,
      username,
      hash,
      credentialTag: credentialTagFor(username, storedHash),
    },
    invalid,
  };
}

let cachedConfig: AdminConfig | undefined;

/** Parses process.env once and caches the result. Never throws. */
export function getAdminConfig(): AdminConfig {
  if (!cachedConfig) {
    const { config, invalid } = parseAdminConfig(process.env);
    if (!config.configured) {
      console.warn(
        `admin: disabled (invalid or missing: ${invalid.join(", ")})`,
      );
    }
    cachedConfig = config;
  }
  return cachedConfig;
}
