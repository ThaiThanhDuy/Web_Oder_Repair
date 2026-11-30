// One purge.mjs run: what is committed, what is rolled back and what is logged.
// No database: see purge.test-helpers.mjs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_URL, installSandbox, pgError } from "./purge.test-helpers.mjs";

const fake = await vi.hoisted(async () =>
  (await import("./purge.test-helpers.mjs")).createFakePg(),
);
vi.mock("pg", () => ({ default: { Client: fake.Client } }));

let cli;
beforeEach(() => {
  cli = installSandbox(fake);
});
afterEach(() => {
  cli.restore();
});

const DELETED_LINE =
  "purge: deleted requests=2 events=5 cutoff=2024-11-29T00:00:00.000Z";

describe("purge.mjs transaction", () => {
  it("does not purge when only imported", async () => {
    vi.resetModules();

    await import("./purge.mjs");

    expect(fake.clients).toHaveLength(0);
    expect(fake.log).toEqual([]);
    expect(cli.signals).toEqual({});
  });

  it("commits a normal run and reports the deleted rows", async () => {
    await cli.runCli();

    expect(fake.log).toEqual([
      ...["connect", "begin", "guard", "count", "delete", "commit", "end"],
      "stdout",
    ]);
    expect(cli.stdout).toEqual([DELETED_LINE]);
    expect(cli.stderr).toEqual([]);
    expect(process.exitCode).toBe(0);
    expect(fake.clients).toHaveLength(1);
  });

  it("connects with a limit on every wait and with TCP keepalive", async () => {
    await cli.runCli();

    expect(fake.clients[0].options).toEqual({
      connectionString: FAKE_URL,
      connectionTimeoutMillis: 10_000,
      lock_timeout: 10_000,
      statement_timeout: 60_000,
      idle_in_transaction_session_timeout: 60_000,
      query_timeout: 70_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    // A run that closes normally never drops the socket.
    expect(fake.log).not.toContain("destroy");
  });

  it("rolls a dry run back without a delete or a commit", async () => {
    await cli.runCli("--dry-run");

    expect(fake.log).toEqual([
      ...["connect", "begin", "guard", "count", "rollback", "end"],
      "stdout",
    ]);
    expect(cli.stdout).toEqual([
      "purge: dry run requests=3 events=5 cutoff=2024-11-29T00:00:00.000Z",
    ]);
    expect(process.exitCode).toBe(0);
  });

  it("passes --cutoff to every purge statement", async () => {
    await cli.runCli("--cutoff=2000-06-01T00:00:00Z");

    expect(fake.params).toEqual(Array(3).fill([24, "2000-06-01T00:00:00Z"]));
  });

  it("refuses a late cutoff: exit 2, rolled back, no delete", async () => {
    fake.allowed = false;

    await cli.runCli("--cutoff=2999-01-01T00:00:00Z");

    expect(fake.log).toEqual([
      ...["connect", "begin", "guard", "rollback", "end"],
      "stderr",
    ]);
    expect(cli.stderr).toEqual([
      "purge: refused, cutoff is later than the 24-month retention floor",
    ]);
    expect(cli.stdout).toEqual([]);
    expect(process.exitCode).toBe(2);
  });
});

describe("purge.mjs failures", () => {
  it.each([
    ["begin", ["begin"]],
    ["guard", ["begin", "guard"]],
    ["count", ["begin", "guard", "count"]],
    ["delete", ["begin", "guard", "count", "delete"]],
    ["commit", ["begin", "guard", "count", "delete", "commit"]],
  ])("rolls back and logs only the code when %s fails", async (step, ran) => {
    fake.failures[step] = pgError("23503");

    await cli.runCli();

    expect(fake.log).toEqual(["connect", ...ran, "rollback", "end", "stderr"]);
    expect(cli.stderr).toEqual(["purge: failed 23503"]);
    expect(cli.stdout).toEqual([]);
    expect(process.exitCode).toBe(1);
  });

  it("never commits when the rollback of a dry run fails", async () => {
    fake.failures.rollback = pgError("08006");

    await cli.runCli("--dry-run");

    expect(fake.log).not.toContain("delete");
    expect(fake.log).not.toContain("commit");
    expect(cli.stderr).toEqual(["purge: failed 08006"]);
    expect(cli.stdout).toEqual([]);
    expect(process.exitCode).toBe(1);
  });

  it("does not query a client that failed to connect", async () => {
    fake.failures.connect = pgError("ECONNREFUSED");

    await cli.runCli();

    expect(fake.log).toEqual(["connect", "end", "stderr"]);
    expect(cli.stderr).toEqual(["purge: failed ECONNREFUSED"]);
    expect(process.exitCode).toBe(1);
  });

  it("logs only the code when the client cannot be created", async () => {
    fake.failures.construct = pgError("ERR_INVALID_URL");

    await cli.runCli();

    expect(fake.log).toEqual(["stderr"]);
    expect(cli.stderr).toEqual(["purge: failed ERR_INVALID_URL"]);
    expect(process.exitCode).toBe(1);
  });

  it("logs unknown instead of an unsafe error code", async () => {
    fake.failures.delete = pgError(`bad code ${FAKE_URL}`);

    await cli.runCli();

    expect(cli.stderr).toEqual(["purge: failed unknown"]);
  });

  it("keeps the first error when rollback and close also fail", async () => {
    fake.failures.delete = pgError("23503");
    fake.failures.rollback = pgError("08006");
    fake.failures.end = pgError("EPIPE");

    await cli.runCli();

    expect(fake.log).not.toContain("commit");
    expect(cli.stderr).toEqual(["purge: failed 23503"]);
    expect(process.exitCode).toBe(1);
  });

  it("reports a committed delete even if closing then fails", async () => {
    fake.failures.end = pgError("EPIPE");

    await cli.runCli();

    expect(cli.stdout).toEqual([DELETED_LINE]);
    expect(cli.stderr).toEqual([]);
    expect(process.exitCode).toBe(0);
  });

  it("listens for connection errors so node cannot print them", async () => {
    const gate = Promise.withResolvers();
    fake.gates.delete = gate.promise;
    const done = cli.runCli();
    await vi.waitFor(() => expect(fake.log).toContain("delete"));

    // Without a listener an EventEmitter throws the error object.
    expect(() => fake.clients[0].emit("error", pgError("57P01"))).not.toThrow();
    gate.reject(pgError("57P01"));
    await done;

    expect(cli.stderr).toEqual(["purge: failed 57P01"]);
    expect(fake.log).not.toContain("commit");
  });
});

describe("purge.mjs bad invocation", () => {
  it.each([
    [["--dryrun"]],
    [["--dry-run=false"]],
    [["--dry-run", "--force"]],
    [["--repeat", "--cutoff=2000-06-01T00:00:00Z"]],
  ])("never creates a client for %j", async (args) => {
    await cli.runCli(...args);

    expect(fake.clients).toHaveLength(0);
    expect(cli.stderr).toEqual([
      "usage: purge.mjs [--dry-run] [--cutoff=<ISO>] | --repeat",
    ]);
    expect(cli.signals).toEqual({});
    expect(process.exitCode).toBe(2);
  });

  it.each([[[]], [["--repeat"]]])(
    "never creates a client without DATABASE_URL (%j)",
    async (args) => {
      vi.stubEnv("DATABASE_URL", "");

      await cli.runCli(...args);

      expect(fake.clients).toHaveLength(0);
      expect(cli.stderr).toEqual(["DATABASE_URL is not set"]);
      expect(cli.signals).toEqual({});
      expect(process.exitCode).toBe(2);
    },
  );
});
