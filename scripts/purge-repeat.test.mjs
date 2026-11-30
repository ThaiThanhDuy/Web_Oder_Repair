// purge.mjs --repeat: the schedule and how SIGTERM/SIGINT stop it.
// No database: see purge.test-helpers.mjs.
import { spawn } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PURGE_PATH, installSandbox, pgError } from "./purge.test-helpers.mjs";

const fake = await vi.hoisted(async () =>
  (await import("./purge.test-helpers.mjs")).createFakePg(),
);
vi.mock("pg", () => ({ default: { Client: fake.Client } }));

const HOUR = 60 * 60 * 1000;
const SIGNALS = ["SIGTERM", "SIGINT"];

describe("purge.mjs --repeat", () => {
  let cli;
  beforeEach(() => {
    vi.useFakeTimers();
    cli = installSandbox(fake);
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    cli.restore();
  });

  const advance = (ms) => vi.advanceTimersByTimeAsync(ms);

  /** Starts --repeat and lets the first run get as far as it can. */
  async function start(...args) {
    await cli.runCli("--repeat", ...args);
    await advance(0);
  }

  /** Asserts that the next run starts after exactly `ms`. */
  async function expectNextRunAfter(ms) {
    const runs = fake.clients.length;
    await advance(ms - 1);
    expect(fake.clients).toHaveLength(runs);
    await advance(1);
    expect(fake.clients).toHaveLength(runs + 1);
  }

  it("runs at once, then every 24 hours with a new client", async () => {
    await start();

    expect(fake.clients).toHaveLength(1);
    await expectNextRunAfter(24 * HOUR);
    await expectNextRunAfter(24 * HOUR);
    expect(fake.log.filter((step) => step === "commit")).toHaveLength(3);
    expect(fake.log.filter((step) => step === "end")).toHaveLength(3);
    expect(cli.exits).toEqual([]);
  });

  it.each(["connect", "delete", "commit"])(
    "retries 1 hour after a failed %s, then returns to 24 hours",
    async (step) => {
      fake.failures[step] = pgError("08006");
      await start();

      await expectNextRunAfter(HOUR);
      delete fake.failures[step];
      await expectNextRunAfter(HOUR);
      await expectNextRunAfter(24 * HOUR);

      expect(cli.stderr).toEqual(Array(2).fill("purge: failed 08006"));
      expect(cli.stdout).toHaveLength(2);
      expect(cli.exits).toEqual([]);
    },
  );

  it("retries 1 hour after a stuck run whose close also hangs", async () => {
    fake.failures.delete = new Error("Query read timeout");
    fake.failures.rollback = new Error("Query read timeout");
    fake.gates.end = new Promise(() => {});
    await start();
    expect(cli.stderr).toEqual([]);

    await advance(5_000);

    expect(fake.log.slice(-2)).toEqual(["destroy", "stderr"]);
    expect(cli.stderr).toEqual(["purge: failed CLIENT_QUERY_TIMEOUT"]);
    delete fake.gates.end;
    await expectNextRunAfter(HOUR);
    expect(cli.exits).toEqual([]);
  });

  it("stays a dry run on every scheduled run", async () => {
    await start("--dry-run");
    await advance(48 * HOUR);

    expect(fake.clients).toHaveLength(3);
    expect(fake.log).not.toContain("delete");
    expect(fake.log).not.toContain("commit");
    expect(cli.stdout).toHaveLength(3);
    for (const line of cli.stdout) expect(line).toMatch(/^purge: dry run /);
  });

  it("does not schedule while a run is still in progress", async () => {
    const gate = Promise.withResolvers();
    fake.gates.delete = gate.promise;
    await start();

    await advance(72 * HOUR);

    expect(fake.clients).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    gate.resolve();
    await advance(0);
    await expectNextRunAfter(24 * HOUR);
  });

  it.each(SIGNALS)("exits 0 at once on %s while idle", async (signal) => {
    await start();

    cli.signals[signal]();

    expect(cli.exits).toEqual([0]);
    expect(vi.getTimerCount()).toBe(0);
    await advance(72 * HOUR);
    expect(fake.clients).toHaveLength(1);
  });

  it("cancels a pending retry when stopped after a failure", async () => {
    fake.failures.connect = pgError("ECONNREFUSED");
    await start();

    cli.signals.SIGTERM();

    expect(cli.exits).toEqual([0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ...SIGNALS.map((signal) => [signal, "delete"]),
    ["SIGTERM", "connect"],
    ["SIGTERM", "commit"],
  ])("lets the run finish on %s during %s", async (signal, step) => {
    const gate = Promise.withResolvers();
    fake.gates[step] = gate.promise;
    await start();
    expect(fake.log.at(-1)).toBe(step);

    cli.signals[signal]();
    await advance(HOUR);

    expect(cli.exits).toEqual([]);
    expect(fake.log.at(-1)).toBe(step);
    gate.resolve();
    await advance(0);
    expect(fake.log).toEqual([
      ...["connect", "begin", "guard", "count", "delete", "commit", "end"],
      "stdout",
      "exit 0",
    ]);
  });

  it("rolls a failing run back before it exits 0 on a signal", async () => {
    const gate = Promise.withResolvers();
    fake.gates.delete = gate.promise;
    await start();

    cli.signals.SIGTERM();
    gate.reject(pgError("57014"));
    await advance(0);

    expect(fake.log.slice(-5)).toEqual([
      "delete",
      "rollback",
      "end",
      "stderr",
      "exit 0",
    ]);
    expect(fake.log).not.toContain("commit");
  });

  it("is not cut short by repeated signals during a run", async () => {
    const gate = Promise.withResolvers();
    fake.gates.delete = gate.promise;
    await start();

    cli.signals.SIGTERM();
    cli.signals.SIGINT();
    cli.signals.SIGTERM();

    expect(cli.exits).toEqual([]);
    gate.resolve();
    await advance(0);
    expect(cli.exits).toEqual([0]);
    expect(fake.log.indexOf("commit")).toBeLessThan(fake.log.indexOf("exit 0"));
  });
});

// A real process, because only that shows that the timer keeps it alive and
// that real signals reach the handlers. It cannot delete or reach a database:
// --dry-run, port 1 (nothing listens there) and no inherited environment, so
// neither the caller's DATABASE_URL nor any PG* variable gets through.
describe("purge.mjs --repeat process", () => {
  let child;
  afterEach(() => {
    child?.kill("SIGKILL");
  });

  it.each(SIGNALS)(
    "stays up until %s, then exits 0",
    async (signal) => {
      child = spawn(process.execPath, [PURGE_PATH, "--repeat", "--dry-run"], {
        env: { DATABASE_URL: "postgres://fake:fake@127.0.0.1:1/never" },
        stdio: ["ignore", "ignore", "pipe"],
      });
      const closed = new Promise((resolve) => {
        child.on("close", (code, killedBy) => resolve({ code, killedBy }));
      });
      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));

      await vi.waitFor(
        () => expect(stderr).toBe("purge: failed ECONNREFUSED\n"),
        { timeout: 10_000, interval: 20 },
      );
      // Give a process without a pending timer the chance to end on its own.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(child.exitCode).toBeNull();
      child.kill(signal);

      expect(await closed).toEqual({ code: 0, killedBy: null });
    },
    20_000,
  );
});
