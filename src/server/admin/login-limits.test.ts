import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN_LIMITS, createGate, loginGate, loginLimiters } from "./login";
import {
  NOW,
  attempt,
  failTimes,
  makeDeps,
  rejected,
  resetVerify,
  verify,
} from "./login.test-helpers";

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  resetVerify();
});

afterEach(() => vi.restoreAllMocks());

describe("createGate", () => {
  it("allows at most `max` holders until one is released", () => {
    const gate = createGate(2);

    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);
    gate.release();
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);
  });
});

describe("module singletons", () => {
  afterEach(() => {
    loginLimiters.ip.reset();
    loginLimiters.global.reset();
  });

  it("uses the limits of the spec", () => {
    expect(LOGIN_LIMITS).toEqual({
      ipFailures: 10,
      ipWindowMs: 900_000,
      globalFailures: 400,
      globalWindowMs: 3_600_000,
      maxConcurrent: 2,
    });

    for (let i = 0; i < 10; i += 1) loginLimiters.ip.record("ip:x", NOW);
    for (let i = 0; i < 399; i += 1) loginLimiters.global.record("g", NOW);
    expect(loginLimiters.ip.isAllowed("ip:x", NOW)).toBe(false);
    expect(loginLimiters.global.isAllowed("g", NOW)).toBe(true);
    loginLimiters.global.record("g", NOW);
    expect(loginLimiters.global.isAllowed("g", NOW)).toBe(false);

    expect(loginGate.tryAcquire()).toBe(true);
    expect(loginGate.tryAcquire()).toBe(true);
    expect(loginGate.tryAcquire()).toBe(false);
    loginGate.release();
    loginGate.release();
  });
});

describe("processLogin rate limits and gate", () => {
  it("limits one IP to 10 failures per window", async () => {
    const deps = makeDeps();
    await failTimes(deps, 10, "203.0.113.1");
    verify.mockClear();

    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    expect(verify).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith("admin: login rate limited");

    await expect(
      attempt(deps, { clientIp: "203.0.113.2" }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      attempt(deps, { nowMs: NOW + LOGIN_LIMITS.ipWindowMs }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("does not record blocked attempts or successful logins", async () => {
    const deps = makeDeps();
    const record = vi.spyOn(deps.limiters.global, "record");

    await attempt(deps);
    expect(record).not.toHaveBeenCalled();
    await failTimes(deps, 12, "203.0.113.1");
    expect(record).toHaveBeenCalledTimes(10);
  });

  it("shares one quota within an IPv6 /64", async () => {
    const deps = makeDeps();
    await failTimes(deps, 5, "2001:db8:1:2::1");
    await failTimes(deps, 5, "2001:db8:1:2:ffff::2");

    await expect(
      attempt(deps, { clientIp: "2001:db8:1:2::3" }),
    ).resolves.toEqual(rejected("rate_limited"));
    await expect(
      attempt(deps, { clientIp: "2001:db8:1:3::1" }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("puts every unknown client in one bucket", async () => {
    const deps = makeDeps();
    const isAllowed = vi.spyOn(deps.limiters.ip, "isAllowed");
    await failTimes(deps, 10, null);

    await expect(attempt(deps, { clientIp: null })).resolves.toEqual(
      rejected("rate_limited"),
    );
    expect(isAllowed).toHaveBeenLastCalledWith("ip:unknown", NOW);
  });

  it("limits failures across all IPs to 400 per window", async () => {
    const deps = makeDeps();
    for (let i = 0; i < 40; i += 1)
      await failTimes(deps, 10, `198.51.100.${i}`);
    verify.mockClear();

    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    expect(verify).not.toHaveBeenCalled();
  });

  it("is busy, without hashing or recording, when the gate is full", async () => {
    const pending: ((ok: boolean) => void)[] = [];
    verify.mockImplementation(
      () => new Promise<boolean>((resolve) => pending.push(resolve)),
    );
    const deps = makeDeps();
    const record = vi.spyOn(deps.limiters.ip, "record");
    const running = [attempt(deps), attempt(deps)];

    await expect(attempt(deps)).resolves.toEqual(rejected("busy"));
    expect(verify).toHaveBeenCalledTimes(2);
    expect(record).not.toHaveBeenCalled();

    for (const resolve of pending) resolve(true);
    await Promise.all(running);
    verify.mockResolvedValue(true);
    await expect(attempt(deps)).resolves.toMatchObject({ ok: true });
  });

  it("releases the gate and rethrows when verify fails", async () => {
    verify.mockRejectedValue(new Error("argon2 failed"));
    const deps = makeDeps({ gate: createGate(1) });

    await expect(attempt(deps)).rejects.toThrow("argon2 failed");
    expect(deps.gate.tryAcquire()).toBe(true);
  });
});
