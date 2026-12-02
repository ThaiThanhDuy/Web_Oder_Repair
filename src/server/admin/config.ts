import "server-only";
import { argon2Available } from "./password";

// Deliberately not part of getServerEnv(): that schema is all-or-nothing, and a
// missing argon2 must disable the admin only, never booking or health.

let cached: boolean | undefined;

/**
 * Whether the admin area can work (argon2 loads). Cached. Logs fixed lines
 * once: when disabled, and when the retired ADMIN_* variables are still set.
 */
export function adminAvailable(): boolean {
  if (cached === undefined) {
    cached = argon2Available();
    if (!cached) console.warn("admin: disabled (argon2 unavailable)");
    if (process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD_HASH) {
      console.warn(
        "admin: ADMIN_USERNAME and ADMIN_PASSWORD_HASH are ignored (staff accounts are in the database)",
      );
    }
  }
  return cached;
}
