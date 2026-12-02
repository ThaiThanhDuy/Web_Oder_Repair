import "server-only";
import { ADMIN_LIMITS, type LoginFormState } from "@/lib/admin";
import { rateLimitIpKey } from "@/server/client-ip";
import { createRateLimiter, type RateLimiter } from "@/server/rate-limit";
import { parseAdminHash, verifyAdminPassword } from "./password";
import { normalizeUsername } from "./staff-names";

const MINUTE_MS = 60_000;
// The global limiter counts every failure under this one key.
const GLOBAL_KEY = "global";
// NFD is the longest canonically equivalent form that input methods send: at
// most 4 UTF-16 units per NFC unit (UAX #15).
const NFC_MAX_EXPANSION = 4;

export const LOGIN_LIMITS = {
  ipFailures: 10,
  ipWindowMs: 15 * MINUTE_MS,
  accountFailures: 10,
  accountWindowMs: 15 * MINUTE_MS,
  globalFailures: 400,
  globalWindowMs: 60 * MINUTE_MS,
  maxConcurrent: 2,
};

/** A counter of work in flight. `release` only after a successful acquire. */
export function createGate(max: number): {
  tryAcquire(): boolean;
  release(): void;
} {
  let inFlight = 0;
  return {
    tryAcquire() {
      if (inFlight >= max) return false;
      inFlight += 1;
      return true;
    },
    release() {
      inFlight = Math.max(0, inFlight - 1);
    },
  };
}

/** Failures only. In memory, so per app instance and reset on restart. */
export const loginLimiters: {
  ip: RateLimiter;
  account: RateLimiter;
  global: RateLimiter;
} = {
  ip: createRateLimiter({
    limit: LOGIN_LIMITS.ipFailures,
    windowMs: LOGIN_LIMITS.ipWindowMs,
  }),
  account: createRateLimiter({
    limit: LOGIN_LIMITS.accountFailures,
    windowMs: LOGIN_LIMITS.accountWindowMs,
  }),
  global: createRateLimiter({
    limit: LOGIN_LIMITS.globalFailures,
    windowMs: LOGIN_LIMITS.globalWindowMs,
  }),
};

/**
 * Wrong current passwords at the own-password-change form, keyed by account id
 * (`pwchange:<accountId>`). Separate from the login limiters: anonymous failed
 * logins for a username must not lock that user out of changing the password.
 */
export const passwordChangeLimiter: RateLimiter = createRateLimiter({
  limit: LOGIN_LIMITS.accountFailures,
  windowMs: LOGIN_LIMITS.accountWindowMs,
});

/** Bounds the CPU and memory that argon2 can take at once. */
export const loginGate = createGate(LOGIN_LIMITS.maxConcurrent);

/**
 * A constant, valid stored-form hash of a password nobody knows. Unknown and
 * disabled usernames are checked against it so that timing does not reveal them.
 */
export const DUMMY_HASH =
  "argon2id.v19.m19456.t2.p1.q7W2mZ0xKd3Rj8vYc1HnTg.N4pXb9sLq2UeA6wYt0VfZk5MhJc8DrGx3oIaS1lEuBw";

/**
 * Unparsable stored hash: still spend one argon2 run on DUMMY_HASH (same
 * timing), log a fixed line, and refuse.
 */
export async function verifyStoredPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parsed = parseAdminHash(storedHash);
  if (parsed) return verifyAdminPassword(password, parsed);
  console.warn("admin: stored password hash invalid");
  const dummy = parseAdminHash(DUMMY_HASH);
  if (dummy) await verifyAdminPassword(password, dummy);
  return false;
}

export type LoginResult =
  | { ok: true; token: string; accountId: string; username: string }
  | { ok: false; state: Exclude<LoginFormState, { status: "idle" }> };

export interface LoginDeps {
  available: boolean;
  findAccount(
    username: string,
  ): Promise<{ id: string; passwordHash: string; disabled: boolean } | null>;
  verify(password: string, storedHash: string): Promise<boolean>;
  newToken(): string;
  isTrustedDevice(username: string): boolean;
  limiters: { ip: RateLimiter; account: RateLimiter; global: RateLimiter };
  gate: ReturnType<typeof createGate>;
}

function readField(fd: FormData, name: string): string {
  const value = fd.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * The limit applies to the NFC length, as in the hash CLI, so that decomposed
 * Vietnamese input is not refused. The raw length is checked first: huge input
 * is refused without being normalised.
 */
function exceedsLimit(value: string, max: number): boolean {
  return (
    value.length > max * NFC_MAX_EXPANSION ||
    value.normalize("NFC").length > max
  );
}

/**
 * Checks one login attempt. It never says which credential was wrong, and
 * never puts the password in the returned state. Errors from `findAccount`,
 * `verify` and `newToken` propagate.
 */
export async function processLogin(
  fd: FormData,
  ctx: { nowMs: number; clientIp: string | null },
  deps: LoginDeps,
): Promise<LoginResult> {
  const username = readField(fd, "username").trim();
  const password = readField(fd, "password");
  const fail = (
    status: Exclude<LoginFormState["status"], "idle">,
  ): LoginResult => ({
    ok: false,
    state: {
      status,
      username: username.slice(0, ADMIN_LIMITS.usernameMax),
    },
  });

  const { limiters, gate } = deps;
  if (!deps.available) return fail("unavailable");
  if (username === "" || password === "") return fail("invalid_credentials");

  const overlong =
    exceedsLimit(username, ADMIN_LIMITS.usernameMax) ||
    exceedsLimit(password, ADMIN_LIMITS.passwordMax);
  const name = overlong ? null : normalizeUsername(username);
  const trusted = name !== null && deps.isTrustedDevice(name);
  // Without a client IP (no trusted proxy) everyone shares one quota.
  const ipKey = ctx.clientIp
    ? `ip:${rateLimitIpKey(ctx.clientIp)}`
    : "ip:unknown";
  const accountKey = `user:${name ?? "<overlong>"}`;

  if (
    !limiters.ip.isAllowed(ipKey, ctx.nowMs) ||
    (!trusted &&
      (!limiters.account.isAllowed(accountKey, ctx.nowMs) ||
        !limiters.global.isAllowed(GLOBAL_KEY, ctx.nowMs)))
  ) {
    // Fixed text only: no username or IP may reach the log.
    console.warn("admin: login rate limited");
    return fail("rate_limited");
  }

  const failAndRecord = (): LoginResult => {
    limiters.ip.record(ipKey, ctx.nowMs);
    if (!trusted) {
      limiters.account.record(accountKey, ctx.nowMs);
      limiters.global.record(GLOBAL_KEY, ctx.nowMs);
    }
    return fail("invalid_credentials");
  };

  if (name === null) return failAndRecord();

  const account = await deps.findAccount(name);
  if (!gate.tryAcquire()) return fail("busy");
  let passwordOk: boolean;
  const usable = account !== null && !account.disabled;
  try {
    // Also run for an unknown or disabled account, so timing does not reveal it.
    passwordOk = await deps.verify(
      password,
      usable ? account.passwordHash : DUMMY_HASH,
    );
  } finally {
    gate.release();
  }

  if (usable && passwordOk) {
    return {
      ok: true,
      token: deps.newToken(),
      accountId: account.id,
      username: name,
    };
  }
  return failAndRecord();
}
