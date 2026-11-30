// purge.mjs when the database does not cooperate: every wait is bounded.
// No database: see purge.test-helpers.mjs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installSandbox, pgError } from "./purge.test-helpers.mjs";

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

describe("purge.mjs stuck runs", () => {
  it.each([
    ["a lock timeout", "count", pgError("55P03"), "55P03"],
    ["a statement timeout", "delete", pgError("57014"), "57014"],
    [
      "a client-side query timeout",
      "delete",
      new Error("Query read timeout"),
      "CLIENT_QUERY_TIMEOUT",
    ],
    [
      "a client-side timeout on commit",
      "commit",
      new Error("Query read timeout"),
      "CLIENT_QUERY_TIMEOUT",
    ],
    [
      "a connect timeout",
      "connect",
      new Error("timeout expired"),
      "CONNECT_TIMEOUT",
    ],
  ])("fails on %s with a safe line", async (_name, step, error, code) => {
    fake.failures[step] = error;

    await cli.runCli();

    expect(fake.log.slice(-2)).toEqual(["end", "stderr"]);
    expect(cli.stderr).toEqual([`purge: failed ${code}`]);
    expect(cli.stdout).toEqual([]);
    expect(process.exitCode).toBe(1);
  });

  it("gives the rollback after an error its own short limit", async () => {
    fake.failures.delete = new Error("Query read timeout");
    // What pg does: the rollback waits behind the stuck query, then times out.
    fake.failures.rollback = new Error("Query read timeout");

    await cli.runCli();

    expect(fake.queryTimeouts).toEqual([["rollback", 5_000]]);
    expect(fake.log.slice(-3)).toEqual(["rollback", "end", "stderr"]);
    expect(cli.stderr).toEqual(["purge: failed CLIENT_QUERY_TIMEOUT"]);
  });

  describe("when end() never returns", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      fake.gates.end = new Promise(() => {});
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ["a committed run", null, "stdout", 0],
      ["a failed run", pgError("55P03"), "stderr", 1],
    ])(
      "drops the socket after 5 s and reports %s",
      async (_name, failure, output, exitCode) => {
        if (failure) fake.failures.count = failure;
        let finished = false;
        const done = cli.runCli();
        void done.then(() => (finished = true));
        await vi.waitFor(() => expect(fake.log).toContain("end"), {
          interval: 1,
        });

        // vi.waitFor moved the fake clock a few ms, so stay clear of 5 s.
        await vi.advanceTimersByTimeAsync(4_000);
        expect(fake.log).not.toContain("destroy");
        expect(finished).toBe(false);
        await vi.advanceTimersByTimeAsync(1_000);
        await done;

        expect(fake.log.slice(-3)).toEqual(["end", "destroy", output]);
        expect(process.exitCode).toBe(exitCode);
        expect(vi.getTimerCount()).toBe(0);
      },
    );
  });
});
