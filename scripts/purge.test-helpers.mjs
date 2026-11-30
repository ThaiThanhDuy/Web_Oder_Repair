// Harness for running purge.mjs in-process without a database. This code
// HARD-DELETES customer data, so a test must never reach a real server:
//   1. each test file replaces `pg` with the fake below,
//   2. DATABASE_URL is always overwritten with an unresolvable address,
//   3. opening any socket throws, and restore() fails the test on an attempt.
import { EventEmitter } from "node:events";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { expect, vi } from "vitest";

export const PURGE_PATH = fileURLToPath(
  new URL("./purge.mjs", import.meta.url),
);
// ".invalid" never resolves (RFC 2606).
export const FAKE_URL = "postgres://fake:s3cret-pass@db.invalid:1/never";
export const CUTOFF = new Date("2024-11-29T00:00:00.000Z");

/** An error carrying the kind of text that must never reach the logs. */
export function pgError(code) {
  const message = `failed for +84912345678 using ${FAKE_URL}`;
  return Object.assign(new Error(message), { code, detail: message });
}

function stepOf(text) {
  if (["begin", "commit", "rollback"].includes(text)) return text;
  if (/\bas allowed\b/.test(text)) return "guard";
  if (/^\s*with doomed\b/.test(text)) return "count";
  if (/^delete from repair_requests\b/.test(text)) return "delete";
  throw new Error(`unexpected SQL in test: ${text}`);
}

export function createFakePg() {
  const fake = {
    reset() {
      fake.log = []; // ordered steps, output lines and exits of all runs
      fake.clients = [];
      fake.params = [];
      fake.queryTimeouts = []; // [step, ms] of queries with their own limit
      fake.failures = {}; // step -> error to throw
      fake.gates = {}; // step -> promise the step waits for
      fake.allowed = true;
    },
  };
  fake.reset();

  const perform = async (step) => {
    fake.log.push(step);
    await fake.gates[step];
    if (fake.failures[step]) throw fake.failures[step];
  };

  fake.Client = class extends EventEmitter {
    constructor(options) {
      super();
      if (fake.failures.construct) throw fake.failures.construct;
      this.options = options;
      this.connected = false;
      this.connection = {
        stream: { destroy: () => fake.log.push("destroy") },
      };
      fake.clients.push(this);
    }

    async connect() {
      await perform("connect");
      this.connected = true;
    }

    // Like pg: a statement is a string, or an object with its own settings.
    async query(statement, params) {
      const text = typeof statement === "string" ? statement : statement.text;
      const step = stepOf(text);
      // Like pg: a query on a client that never connected does not settle.
      if (!this.connected) {
        fake.log.push(`${step} without a connection`);
        return new Promise(() => {});
      }
      if (params) fake.params.push(params);
      if (statement.query_timeout) {
        fake.queryTimeouts.push([step, statement.query_timeout]);
      }
      await perform(step);
      if (step === "guard") {
        return { rows: [{ allowed: fake.allowed, cutoff: CUTOFF }] };
      }
      if (step === "count") return { rows: [{ requests: 3, events: 5 }] };
      // Differs from the count so a test can tell which one is reported.
      return { rows: [], rowCount: step === "delete" ? 2 : null };
    }

    async end() {
      await perform("end");
    }
  };

  return fake;
}

/**
 * Isolates one in-process CLI run: argv, exit code, console, process.exit and
 * signal handlers. process.exit only records, so unlike the real one it
 * returns: never assert on what the CLI does after an "exit" log entry.
 */
export function installSandbox(fake) {
  fake.reset();
  const argv = process.argv;
  const exitCode = process.exitCode;
  const sandbox = { stdout: [], stderr: [], exits: [], signals: {} };

  vi.stubEnv("DATABASE_URL", FAKE_URL);
  const sockets = vi
    .spyOn(net.Socket.prototype, "connect")
    .mockImplementation(() => {
      throw new Error("tests must not open sockets");
    });

  for (const [method, target] of [
    ["log", sandbox.stdout],
    ["error", sandbox.stderr],
  ]) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      target.push(args.join(" "));
      fake.log.push(method === "log" ? "stdout" : "stderr");
    });
  }

  vi.spyOn(process, "exit").mockImplementation((code) => {
    sandbox.exits.push(code);
    fake.log.push(`exit ${code}`);
  });

  const on = process.on;
  vi.spyOn(process, "on").mockImplementation((event, listener) => {
    if (event === "SIGTERM" || event === "SIGINT") {
      sandbox.signals[event] = listener;
      return process;
    }
    return on.call(process, event, listener);
  });

  /** Executes purge.mjs as if started with `node scripts/purge.mjs ...args`. */
  sandbox.runCli = async (...args) => {
    vi.resetModules();
    process.argv = [process.execPath, PURGE_PATH, ...args];
    await import("./purge.mjs");
  };

  sandbox.restore = () => {
    const attempts = sockets.mock.calls.length;
    process.argv = argv;
    process.exitCode = exitCode;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    expect(attempts, "socket connection attempts").toBe(0);
  };

  return sandbox;
}
