// Staff usernames and display names, shared by the bootstrap CLI and the app.
// Plain ESM with no imports. Nothing here logs.

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

const DISPLAY_NAME_MAX = 60;
// \p{Cc} control characters plus the bidi embedding/override/isolate controls.
const STRIPPED = /[\p{Cc}‪-‮⁦-⁩]/gu;

/**
 * NFC, trim, lower case. Does not check the pattern.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeUsername(raw) {
  return raw.normalize("NFC").trim().toLowerCase();
}

/**
 * @param {string} normalized
 * @returns {boolean}
 */
export function isValidUsername(normalized) {
  return USERNAME_PATTERN.test(normalized);
}

/**
 * NFC, strips control and bidi control characters, collapses runs of spaces.
 * @param {string} raw
 * @returns {string | null} null when empty or longer than 60 UTF-16 units
 */
export function cleanDisplayName(raw) {
  const cleaned = raw
    .normalize("NFC")
    .replace(STRIPPED, "")
    .replace(/ {2,}/g, " ")
    .trim();
  if (cleaned === "" || cleaned.length > DISPLAY_NAME_MAX) return null;
  return cleaned;
}
