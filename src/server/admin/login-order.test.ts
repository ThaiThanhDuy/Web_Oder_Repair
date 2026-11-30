// The order of the processLogin steps, seen where two refusals would apply.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGate } from "./login";
import {
  attempt,
  failTimes,
  makeDeps,
  rejected,
  resetVerify,
  verify,
} from "./login.test-helpers";

const IP = "203.0.113.1";
const LONG = "p".repeat(129);

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetVerify();
});

afterEach(() => vi.restoreAllMocks());

async function blockedDeps(gateSize = 2) {
  const deps = makeDeps({ gate: createGate(gateSize) });
  await failTimes(deps, 10, IP);
  verify.mockClear();
  return deps;
}

describe("processLogin step order", () => {
  it("answers unavailable before looking at fields or limits", async () => {
    const deps = await blockedDeps();

    await expect(
      attempt({ ...deps, config: { configured: false } }, { password: "" }),
    ).resolves.toEqual(rejected("unavailable"));
  });

  it("refuses a blocked client before the length check, unrecorded", async () => {
    const deps = await blockedDeps();
    const record = vi.spyOn(deps.limiters.global, "record");

    await expect(attempt(deps, { password: LONG })).resolves.toEqual(
      rejected("rate_limited"),
    );
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a blocked client before the gate, leaving it free", async () => {
    const deps = await blockedDeps(1);
    const acquire = vi.spyOn(deps.gate, "tryAcquire");

    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    expect(acquire).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it("records an over-long attempt without needing the gate", async () => {
    const deps = makeDeps({ gate: createGate(0) });
    const record = vi.spyOn(deps.limiters.ip, "record");

    await expect(attempt(deps, { password: LONG })).resolves.toEqual(
      rejected("invalid_credentials"),
    );
    expect(record).toHaveBeenCalledOnce();
  });

  it("counts over-long attempts towards the limit", async () => {
    const deps = makeDeps();
    for (let i = 0; i < 10; i += 1) await attempt(deps, { password: LONG });

    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
    expect(verify).not.toHaveBeenCalled();
  });

  it("does not let a success clear earlier failures", async () => {
    const deps = makeDeps();
    await failTimes(deps, 9, IP);
    await expect(attempt(deps)).resolves.toMatchObject({ ok: true });
    await failTimes(deps, 1, IP);

    await expect(attempt(deps)).resolves.toEqual(rejected("rate_limited"));
  });

  it("makes a token only after both credentials match", async () => {
    const newToken = vi.fn(() => "t".repeat(43));
    const deps = makeDeps({ newToken });

    await attempt(deps, { password: "wrong password 1" });
    await attempt(deps, { username: "someone-else" });
    expect(newToken).not.toHaveBeenCalled();

    await attempt(deps);
    expect(newToken).toHaveBeenCalledOnce();
  });
});
