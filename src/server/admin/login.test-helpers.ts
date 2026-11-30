// Shared by the login test files: fake argon2 and token source, real limiters.
import { vi } from "vitest";
import { createRateLimiter } from "@/server/rate-limit";
import type { AdminConfig } from "./config";
import {
  LOGIN_LIMITS,
  createGate,
  processLogin,
  type LoginDeps,
} from "./login";

export const PASSWORD = "correct horse battery";
export const TOKEN = "t".repeat(43);
export const NOW = 1_000_000;
export const CONFIG: AdminConfig = {
  configured: true,
  username: "chucuahang",
  hash: {
    memory: 19456,
    passes: 2,
    parallelism: 1,
    salt: Buffer.alloc(16),
    tag: Buffer.alloc(32),
  },
  credentialTag: "a".repeat(32),
};
// Decomposes into 3 code points: base letter plus two combining marks.
export const COMBINED = "ậ";

export const verify = vi.fn<LoginDeps["verify"]>();

/** Real limiters and gate; only argon2 and the token source are fake. */
export function makeDeps(overrides: Partial<LoginDeps> = {}): LoginDeps {
  return {
    config: CONFIG,
    verify,
    newToken: () => TOKEN,
    limiters: {
      ip: createRateLimiter({
        limit: LOGIN_LIMITS.ipFailures,
        windowMs: LOGIN_LIMITS.ipWindowMs,
      }),
      global: createRateLimiter({
        limit: LOGIN_LIMITS.globalFailures,
        windowMs: LOGIN_LIMITS.globalWindowMs,
      }),
    },
    gate: createGate(LOGIN_LIMITS.maxConcurrent),
    ...overrides,
  };
}

export function form(username: string, password: string): FormData {
  const fd = new FormData();
  fd.set("username", username);
  fd.set("password", password);
  return fd;
}

export function attempt(
  deps: LoginDeps,
  options: {
    username?: string;
    password?: string;
    clientIp?: string | null;
    nowMs?: number;
  } = {},
) {
  const {
    username = "chucuahang",
    password = PASSWORD,
    clientIp = "203.0.113.1",
    nowMs = NOW,
  } = options;
  return processLogin(form(username, password), { nowMs, clientIp }, deps);
}

export async function failTimes(
  deps: LoginDeps,
  times: number,
  clientIp: string | null,
): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await attempt(deps, { password: "wrong password 1", clientIp });
  }
}

export function rejected(status: string, username = "chucuahang") {
  return { ok: false, state: { status, username } };
}

/** Like the real check, which normalises before hashing. */
export function resetVerify(): void {
  verify.mockReset();
  verify.mockImplementation(async (password) => password === PASSWORD);
}
