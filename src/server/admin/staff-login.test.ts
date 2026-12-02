import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "@/server/rate-limit";
import {
  DUMMY_HASH,
  LOGIN_LIMITS,
  createGate,
  processLogin,
  verifyStoredPassword,
  type LoginDeps,
} from "./staff-login";
import { parseAdminHash } from "./password";

const PASSWORD = "correct horse battery";
const TOKEN = "t".repeat(43);
const NOW = 1_000_000;
const HASH = "stored-hash-of-an";
const ACCOUNT = { id: "acc-1", passwordHash: HASH, disabled: false };

const verify = vi.fn<LoginDeps["verify"]>();
const findAccount = vi.fn<LoginDeps["findAccount"]>();

function makeDeps(overrides: Partial<LoginDeps> = {}): LoginDeps {
  return {
    available: true,
    findAccount,
    verify,
    newToken: () => TOKEN,
    isTrustedDevice: () => false,
    limiters: {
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
    },
    gate: createGate(LOGIN_LIMITS.maxConcurrent),
    ...overrides,
  };
}

function form(username: string, password: string): FormData {
  const fd = new FormData();
  fd.set("username", username);
  fd.set("password", password);
  return fd;
}

function attempt(
  deps: LoginDeps,
  o: { username?: string; password?: string; ip?: string | null } = {},
) {
  const { username = "an", password = PASSWORD, ip = "203.0.113.1" } = o;
  return processLogin(
    form(username, password),
    { nowMs: NOW, clientIp: ip },
    deps,
  );
}

const rejected = (status: string, username = "an") => ({
  ok: false,
  state: { status, username },
});

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  verify.mockReset();
  verify.mockImplementation(async (password, hash) => {
    return password === PASSWORD && hash === HASH;
  });
  findAccount.mockReset();
  findAccount.mockImplementation(async (name) =>
    name === "an" ? ACCOUNT : null,
  );
});

afterEach(() => vi.restoreAllMocks());

describe("processLogin", () => {
  it("returns the token and account for right credentials", async () => {
    await expect(attempt(makeDeps())).resolves.toEqual({
      ok: true,
      token: TOKEN,
      accountId: "acc-1",
      username: "an",
    });
    expect(findAccount).toHaveBeenCalledWith("an");
  });

  it("normalises the username before lookup", async () => {
    const result = await attempt(makeDeps(), { username: "  AN " });
    expect(result).toMatchObject({ ok: true, username: "an" });
  });

  it("is unavailable first, before fields, limits or lookup", async () => {
    const deps = makeDeps({ available: false });
    await expect(attempt(deps, { password: "" })).resolves.toEqual(
      rejected("unavailable", "an"),
    );
    expect(findAccount).not.toHaveBeenCalled();
  });

  it("rejects empty fields without lookup or recording", async () => {
    const deps = makeDeps();
    const record = vi.spyOn(deps.limiters.ip, "record");
    await expect(attempt(deps, { username: "  " })).resolves.toEqual(
      rejected("invalid_credentials", ""),
    );
    await expect(attempt(deps, { password: "" })).resolves.toEqual(
      rejected("invalid_credentials"),
    );
    expect(record).not.toHaveBeenCalled();
    expect(findAccount).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it("refuses an over-long field, recorded, without lookup or hashing", async () => {
    const deps = makeDeps();
    const ip = vi.spyOn(deps.limiters.ip, "record");
    const account = vi.spyOn(deps.limiters.account, "record");
    const global = vi.spyOn(deps.limiters.global, "record");
    await expect(attempt(deps, { password: "p".repeat(129) })).resolves.toEqual(
      rejected("invalid_credentials"),
    );
    expect(ip).toHaveBeenCalledTimes(1);
    expect(account).toHaveBeenCalledWith("user:<overlong>", NOW);
    expect(global).toHaveBeenCalledTimes(1);
    expect(findAccount).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it("gives an unknown username the same answer, hashing the dummy", async () => {
    const result = await attempt(makeDeps(), { username: "nobody" });
    expect(result).toEqual(rejected("invalid_credentials", "nobody"));
    expect(verify).toHaveBeenCalledWith(PASSWORD, DUMMY_HASH);
  });

  it("refuses a disabled account even with the right password", async () => {
    findAccount.mockResolvedValue({ ...ACCOUNT, disabled: true });
    await expect(attempt(makeDeps())).resolves.toEqual(
      rejected("invalid_credentials"),
    );
    expect(verify).toHaveBeenCalledWith(PASSWORD, DUMMY_HASH);
    expect(verify).not.toHaveBeenCalledWith(PASSWORD, HASH);
  });

  it("refuses a wrong password against the stored hash", async () => {
    await expect(
      attempt(makeDeps(), { password: "wrong password 1" }),
    ).resolves.toEqual(rejected("invalid_credentials"));
    expect(verify).toHaveBeenCalledWith("wrong password 1", HASH);
  });

  it("answers busy without hashing when the gate is full, unrecorded", async () => {
    const deps = makeDeps({ gate: createGate(0) });
    const record = vi.spyOn(deps.limiters.ip, "record");
    await expect(attempt(deps)).resolves.toEqual(rejected("busy"));
    expect(verify).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("releases the gate when verify throws, and propagates", async () => {
    const deps = makeDeps({ gate: createGate(1) });
    verify.mockRejectedValueOnce(new Error("boom"));
    await expect(attempt(deps)).rejects.toThrow("boom");
    await expect(attempt(deps)).resolves.toMatchObject({ ok: true });
  });

  it("never puts the password in the state", async () => {
    const result = await attempt(makeDeps(), { password: "wrong password 1" });
    expect(JSON.stringify(result)).not.toContain("wrong password 1");
  });

  it("slices the shown username to 64 characters", async () => {
    const result = await attempt(makeDeps(), { username: "u".repeat(80) });
    expect(result).toEqual(rejected("invalid_credentials", "u".repeat(64)));
  });
});

describe("processLogin limits", () => {
  async function failFromManyIps(deps: LoginDeps, times: number) {
    for (let i = 0; i < times; i += 1) {
      await attempt(deps, {
        password: "wrong password 1",
        ip: `198.51.100.${i}`,
      });
    }
  }

  it("locks one username after 10 failures from 10 IPs", async () => {
    const deps = makeDeps();
    await failFromManyIps(deps, 10);
    verify.mockClear();
    findAccount.mockClear();
    await expect(attempt(deps, { ip: "192.0.2.77" })).resolves.toEqual(
      rejected("rate_limited"),
    );
    expect(verify).not.toHaveBeenCalled();
    expect(findAccount).not.toHaveBeenCalled();
  });

  it("counts an unknown username like a real one", async () => {
    const deps = makeDeps();
    for (let i = 0; i < 10; i += 1) {
      await attempt(deps, { username: "nobody", ip: `198.51.100.${i}` });
    }
    await expect(
      attempt(deps, { username: "nobody", ip: "192.0.2.77" }),
    ).resolves.toEqual(rejected("rate_limited", "nobody"));
  });

  it("does not lock other usernames", async () => {
    const deps = makeDeps();
    await failFromManyIps(deps, 10);
    await expect(
      attempt(deps, { username: "other", ip: "192.0.2.77" }),
    ).resolves.toEqual(rejected("invalid_credentials", "other"));
  });

  it("lets a trusted device through the account limit and records no account failure", async () => {
    const deps = makeDeps({ isTrustedDevice: (n) => n === "an" });
    const account = vi.spyOn(deps.limiters.account, "record");
    const global = vi.spyOn(deps.limiters.global, "record");
    await failFromManyIps(deps, 10);
    expect(account).not.toHaveBeenCalled();
    expect(global).not.toHaveBeenCalled();
    await expect(attempt(deps, { ip: "192.0.2.77" })).resolves.toMatchObject({
      ok: true,
    });
  });

  it("an account lockout by strangers does not stop a trusted device", async () => {
    const strangers = makeDeps();
    await failFromManyIps(strangers, 10);
    const trusted = {
      ...strangers,
      isTrustedDevice: () => true,
    };
    await expect(attempt(trusted, { ip: "192.0.2.77" })).resolves.toMatchObject(
      { ok: true },
    );
  });

  it("blocks everyone but trusted devices after 400 global failures", async () => {
    const deps = makeDeps();
    for (let i = 0; i < LOGIN_LIMITS.globalFailures; i += 1) {
      deps.limiters.global.record("global", NOW);
    }
    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    const trusted = { ...deps, isTrustedDevice: () => true };
    await expect(attempt(trusted)).resolves.toMatchObject({ ok: true });
  });

  it("applies the per-IP limit even to a trusted device", async () => {
    const deps = makeDeps({ isTrustedDevice: () => true });
    for (let i = 0; i < 10; i += 1) {
      await attempt(deps, { password: "wrong password 1" });
    }
    verify.mockClear();
    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    expect(verify).not.toHaveBeenCalled();
  });

  it("does not ask about the device for an over-long username", async () => {
    const isTrustedDevice = vi.fn(() => true);
    const deps = makeDeps({ isTrustedDevice });
    await attempt(deps, { username: "u".repeat(65) });
    expect(isTrustedDevice).not.toHaveBeenCalled();
  });

  it("logs a fixed line only when rate limited", async () => {
    const deps = makeDeps();
    await failFromManyIps(deps, 10);
    await attempt(deps, { ip: "192.0.2.77" });
    expect(console.warn).toHaveBeenCalledWith("admin: login rate limited");
  });
});

describe("DUMMY_HASH and verifyStoredPassword", () => {
  it("DUMMY_HASH is a parsable stored hash", () => {
    expect(parseAdminHash(DUMMY_HASH)).toMatchObject({
      memory: 19456,
      passes: 2,
      parallelism: 1,
    });
  });

  it("returns false and logs a fixed line for a garbage hash", async () => {
    await expect(verifyStoredPassword(PASSWORD, "garbage")).resolves.toBe(
      false,
    );
    expect(console.warn).toHaveBeenCalledWith(
      "admin: stored password hash invalid",
    );
  });
});
