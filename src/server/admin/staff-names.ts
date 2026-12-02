import "server-only";

// The implementation is plain ESM so that the bootstrap CLI can run it without a build.
export {
  USERNAME_PATTERN,
  cleanDisplayName,
  isValidUsername,
  normalizeUsername,
} from "../../../scripts/staff-names.mjs";
