// loginAction with the REAL pipeline, limiters, gate and client-IP parsing.
// Only argon2, the account and session stores, headers, cookies and env are fake.
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN_INITIAL_STATE } from "@/lib/admin";
import { startAdminSession } from "@/server/admin/auth";
import { findLoginAccount } from "@/server/admin/accounts-repo";
import { verifyDeviceToken } from "@/server/admin/device-cookie";
import { verifyAdminPassword } from "@/server/admin/password";
import {
  DUMMY_HASH,
  LOGIN_LIMITS,
  loginGate,
  loginLimiters,
} from "@/server/admin/staff-login";
import { loginAction } from "./actions";

const { requestHeaders, jar } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
  // `known` is what the browser sends; `set` records what the action stores.
  jar: {
    known: new Map<string, string>(),
    set: vi.fn(),
  },
}));

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders.current,
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.known.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: jar.set,
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({ TRUSTED_PROXY_HOPS: 1, FORM_TOKEN_SECRET: SECRET }),
}));
vi.mock("@/server/admin/auth", () => ({ startAdminSession: vi.fn() }));
vi.mock("@/server/admin/password", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/password")>()),
  verifyAdminPassword: vi.fn(),
}));
vi.mock("@/server/admin/accounts-repo", () => ({ findLoginAccount: vi.fn() }));
vi.mock("@/server/admin/config", () => ({ adminAvailable: () => true }));

const SECRET = "s".repeat(40);
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
// A valid stored hash that is not DUMMY_HASH; the fake argon2 tells them apart.
const ACCOUNT_HASH = DUMMY_HASH.replace("q7W2", "A7W2");
const RIGHT = "right-Passw0rd-secret";
const WRONG = "wrong-Passw0rd-secret";
const CLIENT_IP = "203.0.113.77";
const START = new Date("2026-11-30T00:00:00Z").getTime();

/** What Caddy sends: client-supplied entries first, the real peer last. */
function from(peer: string, spoofed?: string): void {
  requestHeaders.current = new Headers({
    "x-forwarded-for": spoofed ? `${spoofed}, ${peer}` : peer,
  });
}

function isAccountHash(parsed: { salt: Buffer }): boolean {
  return parsed.salt.toString("base64url").startsWith("A7W2");
}

function submit(
  password: string,
  extra: Record<string, string> = {},
  username = "secret-owner",
) {
  const fd = new FormData();
  const fields = { username, password, ...extra };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return loginAction(LOGIN_INITIAL_STATE, fd);
}

async function failFrom(
  peer: string,
  times: number,
  username = "secret-owner",
): Promise<void> {
  from(peer);
  for (let i = 0; i < times; i += 1) await submit(WRONG, {}, username);
}

const CONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;
const logged: unknown[][] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  vi.clearAllMocks();
  loginLimiters.ip.reset();
  loginLimiters.account.reset();
  loginLimiters.global.reset();
  jar.known.clear();
  logged.length = 0;
  for (const method of CONSOLE) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
  }
  vi.mocked(findLoginAccount).mockImplementation(async (name) =>
    name === "secret-owner"
      ? { id: ACCOUNT_ID, passwordHash: ACCOUNT_HASH, disabled: false }
      : null,
  );
  // Right only for the right password against the account's own hash.
  vi.mocked(verifyAdminPassword).mockImplementation(
    async (password, parsed) => password === RIGHT && isAccountHash(parsed),
  );
  from(CLIENT_IP);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("login redirect target", () => {
  it("is /admin, whatever return-to fields the post carries", async () => {
    await expect(
      submit(RIGHT, {
        next: "https://evil.example/",
        redirect: "//evil.example",
        returnTo: "/\\evil.example",
        callbackUrl: "javascript:alert(1)",
      }),
    ).rejects.toThrow("redirect:/admin");

    expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin");
  });

  it("ignores a token supplied by the client", async () => {
    await expect(submit(RIGHT, { token: "f".repeat(43) })).rejects.toThrow(
      "redirect:/admin",
    );

    const [, token] = vi.mocked(startAdminSession).mock.calls[0]!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(token).not.toBe("f".repeat(43));
  });
});

describe("login sessions and device cookie", () => {
  it("starts the session for the account, then sets the device cookie", async () => {
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");

    expect(startAdminSession).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT_ID,
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    );
    const [name, value, options] = jar.set.mock.calls[0]!;
    expect(name).toBe("staff_device");
    expect(options).toMatchObject({ httpOnly: true, sameSite: "strict" });
    expect(verifyDeviceToken(value, "secret-owner", Date.now(), SECRET)).toBe(
      true,
    );
    expect(jar.set).toHaveBeenCalledOnce();
  });

  it("sets no cookie when the login is refused", async () => {
    await submit(WRONG);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("lets a known device past the account lockout, not past the IP one", async () => {
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");
    const device = jar.set.mock.calls[0]![1] as string;
    // Ten failures for this username from ten addresses, on unknown devices.
    for (let i = 0; i < LOGIN_LIMITS.accountFailures; i += 1) {
      from(`198.51.100.${i}`);
      await submit(WRONG);
    }

    jar.known.set("staff_device", device);
    from("192.0.2.50");
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");
    jar.known.clear();
    from("192.0.2.51");
    await expect(submit(RIGHT)).resolves.toMatchObject({
      status: "rate_limited",
    });
  });
});

describe("login limits through the action", () => {
  it("cannot be reset by rotating a spoofed X-Forwarded-For", async () => {
    for (let i = 0; i < LOGIN_LIMITS.ipFailures; i += 1) {
      from(CLIENT_IP, `198.51.100.${i}`);
      await submit(WRONG);
    }
    vi.mocked(verifyAdminPassword).mockClear();
    from(CLIENT_IP, "192.0.2.200");

    // Even the right password is refused, without argon2 or a session.
    await expect(submit(RIGHT)).resolves.toMatchObject({
      status: "rate_limited",
    });
    expect(verifyAdminPassword).not.toHaveBeenCalled();
    expect(startAdminSession).not.toHaveBeenCalled();
  });

  it("lets the same client in once its 15 minutes are over", async () => {
    await failFrom(CLIENT_IP, LOGIN_LIMITS.ipFailures);

    vi.setSystemTime(START + LOGIN_LIMITS.ipWindowMs - 1);
    await expect(submit(RIGHT)).resolves.toMatchObject({
      status: "rate_limited",
    });
    vi.setSystemTime(START + LOGIN_LIMITS.ipWindowMs);
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");
  });

  /**
   * Failures are recorded after argon2 returns, so attempts already in flight
   * all passed the limit check. The gate bounds the overshoot: at most
   * `maxConcurrent - 1` hashes beyond the limit.
   */
  it("overshoots the IP limit by at most one under concurrency", async () => {
    await failFrom(CLIENT_IP, LOGIN_LIMITS.ipFailures - 1);
    vi.mocked(verifyAdminPassword).mockClear();
    const pending: ((ok: boolean) => void)[] = [];
    vi.mocked(verifyAdminPassword).mockImplementation(
      () => new Promise<boolean>((resolve) => pending.push(resolve)),
    );

    const burst = Array.from({ length: 6 }, () => submit(WRONG));
    await vi.waitFor(() =>
      expect(pending).toHaveLength(LOGIN_LIMITS.maxConcurrent),
    );
    for (const resolve of pending) resolve(false);
    const states = (await Promise.all(burst)).map((state) => state.status);

    expect(states.filter((s) => s === "busy")).toHaveLength(4);
    expect(verifyAdminPassword).toHaveBeenCalledTimes(2);
    await expect(submit(WRONG)).resolves.toMatchObject({
      status: "rate_limited",
    });
    expect(verifyAdminPassword).toHaveBeenCalledTimes(2);
  });

  // Documents the global window that the next (failing) expectation is about.
  it("keeps a global lockout for the full 60 minutes", async () => {
    // Different usernames, so that only the global limiter is reached.
    for (let i = 0; i < 40; i += 1) {
      await failFrom(`198.51.100.${i}`, 10, `user-${i}`);
    }
    from(CLIENT_IP);

    for (const waited of [LOGIN_LIMITS.ipWindowMs, 59 * 60_000]) {
      vi.setSystemTime(START + waited);
      await expect(submit(RIGHT)).resolves.toMatchObject({
        status: "rate_limited",
      });
    }
    vi.setSystemTime(START + LOGIN_LIMITS.globalWindowMs);
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");
  });
});

describe("login logging", () => {
  it("never writes credentials, the IP or a token, on any outcome", async () => {
    // success, wrong password, wrong username, over-long, then rate limited
    await expect(submit(RIGHT)).rejects.toThrow("redirect:/admin");
    const token = vi.mocked(startAdminSession).mock.calls[0]![1];
    await submit(WRONG);
    await submit(RIGHT, {}, "intruder-name-secret");
    await submit("x-secret".repeat(100));
    await failFrom(CLIENT_IP, LOGIN_LIMITS.ipFailures);
    // errors that carry every secret, from argon2 and from the session store
    from("192.0.2.9");
    const leaky = () =>
      new Error(`secret-owner ${RIGHT} ${token} ${CLIENT_IP} secret`);
    vi.mocked(verifyAdminPassword).mockRejectedValueOnce(leaky());
    await expect(submit(RIGHT)).resolves.toEqual({
      status: "server_error",
      username: "secret-owner",
    });
    vi.mocked(startAdminSession).mockRejectedValueOnce(leaky());
    await expect(submit(RIGHT)).resolves.toMatchObject({
      status: "server_error",
    });

    expect(new Set(logged.map((args) => JSON.stringify(args)))).toEqual(
      new Set([
        '["admin: login rate limited"]',
        '["admin: login failed (server error)"]',
      ]),
    );
  });

  it("never returns the password in any state", async () => {
    const states = [await submit(WRONG)];
    vi.mocked(verifyAdminPassword).mockRejectedValueOnce(new Error("x"));
    states.push(await submit(WRONG));
    await failFrom(CLIENT_IP, LOGIN_LIMITS.ipFailures);
    states.push(await submit(WRONG));
    loginLimiters.ip.reset();
    loginLimiters.account.reset();
    expect(loginGate.tryAcquire()).toBe(true);
    expect(loginGate.tryAcquire()).toBe(true);
    states.push(await submit(WRONG));
    loginGate.release();
    loginGate.release();

    expect(states.map((state) => state.status)).toEqual([
      "invalid_credentials",
      "server_error",
      "rate_limited",
      "busy",
    ]);
    expect(JSON.stringify(states)).not.toContain(WRONG);
  });
});
