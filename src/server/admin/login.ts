import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { ADMIN_LIMITS, type LoginFormState } from "@/lib/admin";
import { rateLimitIpKey } from "@/server/client-ip";
import { createRateLimiter, type RateLimiter } from "@/server/rate-limit";
import type { AdminConfig } from "./config";
import type { ParsedAdminHash } from "./password";

const MINUTE_MS = 60_000;
// The global limiter counts every failure under this one key.
const GLOBAL_KEY = "global";
// NFD is the longest canonically equivalent form that input methods send: at
// most 4 UTF-16 units per NFC unit (UAX #15).
const NFC_MAX_EXPANSION = 4;

export const LOGIN_LIMITS = {
  ipFailures: 10,
  ipWindowMs: 15 * MINUTE_MS,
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
export const loginLimiters: { ip: RateLimiter; global: RateLimiter } = {
  ip: createRateLimiter({
    limit: LOGIN_LIMITS.ipFailures,
    windowMs: LOGIN_LIMITS.ipWindowMs,
  }),
  global: createRateLimiter({
    limit: LOGIN_LIMITS.globalFailures,
    windowMs: LOGIN_LIMITS.globalWindowMs,
  }),
};

/** Bounds the CPU and memory that argon2 can take at once. */
export const loginGate = createGate(LOGIN_LIMITS.maxConcurrent);

export type LoginResult =
  | { ok: true; token: string }
  | { ok: false; state: Exclude<LoginFormState, { status: "idle" }> };

export interface LoginDeps {
  config: AdminConfig;
  verify(password: string, hash: ParsedAdminHash): Promise<boolean>;
  newToken(): string;
  limiters: { ip: RateLimiter; global: RateLimiter };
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

/** Same normalisation as the configured username; digests have equal length. */
function usernameMatches(input: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(
    digest(input.normalize("NFC").trim().toLowerCase()),
    digest(expected),
  );
}

/**
 * Checks one login attempt. It never says which credential was wrong, and
 * never puts the password in the returned state. Errors from `verify` and
 * `newToken` propagate.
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

  const { config, limiters, gate } = deps;
  if (!config.configured) return fail("unavailable");
  if (username === "" || password === "") return fail("invalid_credentials");

  // Without a client IP (no trusted proxy) everyone shares one quota.
  const ipKey = ctx.clientIp
    ? `ip:${rateLimitIpKey(ctx.clientIp)}`
    : "ip:unknown";
  if (
    !limiters.ip.isAllowed(ipKey, ctx.nowMs) ||
    !limiters.global.isAllowed(GLOBAL_KEY, ctx.nowMs)
  ) {
    // Fixed text only: no username or IP may reach the log.
    console.warn("admin: login rate limited");
    return fail("rate_limited");
  }

  const failAndRecord = (): LoginResult => {
    limiters.ip.record(ipKey, ctx.nowMs);
    limiters.global.record(GLOBAL_KEY, ctx.nowMs);
    return fail("invalid_credentials");
  };

  if (
    exceedsLimit(username, ADMIN_LIMITS.usernameMax) ||
    exceedsLimit(password, ADMIN_LIMITS.passwordMax)
  ) {
    return failAndRecord();
  }

  if (!gate.tryAcquire()) return fail("busy");
  let passwordOk: boolean;
  try {
    // Also run for a wrong username, so that timing does not reveal it.
    passwordOk = await deps.verify(password, config.hash);
  } finally {
    gate.release();
  }

  const usernameOk = usernameMatches(username, config.username);
  if (passwordOk && usernameOk) return { ok: true, token: deps.newToken() };
  return failAndRecord();
}
