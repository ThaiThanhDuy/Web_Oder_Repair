// Admin password hashing (argon2id from node:crypto), shared by the hash CLI and
// the app. Plain ESM that imports only node:crypto. Nothing here logs.
//
// Stored form, free of "$" so that .env expansion, Compose interpolation and
// shells leave it alone:
//   argon2id.v19.m<m>.t<t>.p<p>.<salt base64url>.<tag base64url>
//
// Default import: on a Node without argon2, a named import would fail to load
// instead of letting argon2Available() report it.
import crypto from "node:crypto";

export const ARGON2_PARAMS = {
  memory: 19456,
  passes: 2,
  parallelism: 1,
  tagLength: 32,
  saltLength: 16,
};
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
// Fewest distinct code points a password must contain.
export const PASSWORD_MIN_DISTINCT = 6;

const HASH_PATTERN =
  /^argon2id\.v19\.m(\d{5})\.t(\d{1,2})\.p(\d)\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;

// Accepted cost range of a stored hash, so that a typo cannot make one login
// attempt cost gigabytes of memory.
const BOUNDS = {
  memory: [19456, 65536],
  passes: [2, 10],
  parallelism: [1, 4],
};

/**
 * @typedef {object} AdminHash
 * @property {number} memory KiB
 * @property {number} passes
 * @property {number} parallelism
 * @property {Buffer} salt
 * @property {Buffer} tag
 */

/** @returns {boolean} */
export function argon2Available() {
  return typeof crypto.argon2 === "function";
}

/**
 * Length is counted after NFC, so that both Unicode forms get the same answer.
 * Order: too_short, too_long, too_simple (fewer than 6 distinct code points).
 * @param {string} password
 * @returns {null | "too_short" | "too_long" | "too_simple"}
 */
export function checkPasswordPolicy(password) {
  const nfc = password.normalize("NFC");
  if (nfc.length < PASSWORD_MIN) return "too_short";
  if (nfc.length > PASSWORD_MAX) return "too_long";
  if (new Set(nfc).size < PASSWORD_MIN_DISTINCT) return "too_simple";
  return null;
}

/**
 * @param {string} password
 * @param {{ memory: number, passes: number, parallelism: number,
 *   salt: Buffer, tagLength: number }} params
 * @returns {Promise<Buffer>}
 */
function deriveTag(password, { memory, passes, parallelism, salt, tagLength }) {
  // Phones can send Vietnamese diacritics composed or decomposed.
  const message = password.normalize("NFC");
  return new Promise((resolve, reject) => {
    crypto.argon2(
      "argon2id",
      { message, nonce: salt, memory, passes, parallelism, tagLength },
      (error, tag) => (error ? reject(error) : resolve(tag)),
    );
  });
}

/**
 * @param {string} password
 * @param {Buffer} [salt]
 * @returns {Promise<string>} the stored form
 */
export async function hashAdminPassword(
  password,
  salt = crypto.randomBytes(ARGON2_PARAMS.saltLength),
) {
  const { memory, passes, parallelism, tagLength } = ARGON2_PARAMS;
  const tag = await deriveTag(password, {
    memory,
    passes,
    parallelism,
    salt,
    tagLength,
  });
  return [
    "argon2id",
    "v19",
    `m${memory}`,
    `t${passes}`,
    `p${parallelism}`,
    salt.toString("base64url"),
    tag.toString("base64url"),
  ].join(".");
}

/**
 * @param {number} value
 * @param {number[]} bounds inclusive [min, max]
 */
function isWithin(value, [min = 0, max = 0]) {
  return value >= min && value <= max;
}

/**
 * Strict: anything but the stored form within the cost bounds is null. Never
 * throws.
 * @param {unknown} value
 * @returns {AdminHash | null}
 */
export function parseAdminHash(value) {
  if (typeof value !== "string") return null;
  const match = HASH_PATTERN.exec(value);
  if (!match) return null;
  const [, m = "", t = "", p = "", salt = "", tag = ""] = match;
  const memory = Number(m);
  const passes = Number(t);
  const parallelism = Number(p);
  if (
    !isWithin(memory, BOUNDS.memory) ||
    !isWithin(passes, BOUNDS.passes) ||
    !isWithin(parallelism, BOUNDS.parallelism)
  ) {
    return null;
  }
  return {
    memory,
    passes,
    parallelism,
    salt: Buffer.from(salt, "base64url"),
    tag: Buffer.from(tag, "base64url"),
  };
}

/**
 * @param {string} password
 * @param {AdminHash} parsed
 * @returns {Promise<boolean>}
 */
export async function verifyAdminPassword(password, parsed) {
  const tag = await deriveTag(password, {
    memory: parsed.memory,
    passes: parsed.passes,
    parallelism: parsed.parallelism,
    salt: parsed.salt,
    tagLength: parsed.tag.length,
  });
  return crypto.timingSafeEqual(tag, parsed.tag);
}
