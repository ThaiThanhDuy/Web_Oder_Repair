import "server-only";
import type { parseAdminHash } from "../../../scripts/admin-password-core.mjs";

// The implementation is plain ESM so that the hash CLI can run it without a build.
export {
  ARGON2_PARAMS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  argon2Available,
  checkPasswordPolicy,
  hashAdminPassword,
  parseAdminHash,
  verifyAdminPassword,
} from "../../../scripts/admin-password-core.mjs";

export type ParsedAdminHash = NonNullable<ReturnType<typeof parseAdminHash>>;
