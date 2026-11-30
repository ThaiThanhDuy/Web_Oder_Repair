// Retention purge CLI, used by `npm run db:purge` and the `purge` container.
// Plain ESM that only needs runtime dependencies. Output carries counts and the
// cutoff only: never rows, ids or error messages.
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  GuardError,
  UsageError,
  parsePurgeArgs,
  purgeExpired,
  safeErrorCode,
} from "./purge-core.mjs";

const USAGE = "usage: purge.mjs [--dry-run] [--cutoff=<ISO>] | --repeat";
const HOUR_MS = 60 * 60 * 1000;
const NEXT_RUN_MS = 24 * HOUR_MS;
const RETRY_MS = HOUR_MS;

// Limits, so that a stuck run fails (and --repeat retries) instead of hanging.
const CLIENT_LIMITS = {
  connectionTimeoutMillis: 10_000,
  // Server side: a wait for a lock (55P03) and one statement (57014).
  lock_timeout: 10_000,
  statement_timeout: 60_000,
  // Server side: free the row locks if this client vanishes mid-transaction.
  idle_in_transaction_session_timeout: 60_000,
  // Client side, for a server that stops answering. Longer than
  // statement_timeout, so that a reachable server reports its own code first.
  query_timeout: 70_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
};
/** For the rollback after an error, and for closing the connection. */
const CLOSE_TIMEOUT_MS = 5_000;

/**
 * end() waits for the server to hang up, which a half-open connection never
 * does: after the limit the socket is dropped. A failed close is ignored so that
 * it cannot replace the outcome of the run.
 */
async function close(client) {
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      client.connection.stream.destroy();
      resolve();
    }, CLOSE_TIMEOUT_MS);
  });
  await Promise.race([client.end().catch(() => {}), deadline]);
  clearTimeout(timer);
}

/** One purge in its own connection and transaction. */
async function runOnce(connectionString, { cutoff, dryRun }) {
  let client;
  let connected = false;
  try {
    // Inside try: a bad URL throws here with the URL attached to the error.
    client = new pg.Client({ connectionString, ...CLIENT_LIMITS });
    // A dropped connection also rejects the pending or next query. Without a
    // listener, node would crash and print the whole error object.
    client.on("error", () => {});
    await client.connect();
    connected = true;
    await client.query("begin");
    const result = await purgeExpired(client, { cutoff, dryRun });
    await client.query(dryRun ? "rollback" : "commit");
    return result;
  } catch (error) {
    // pg never settles a query on a client that failed to connect.
    if (connected) {
      // After a client-side timeout the stuck query still blocks the
      // connection, so this waits in pg's queue until its own limit.
      await client
        .query({ text: "rollback", query_timeout: CLOSE_TIMEOUT_MS })
        .catch(() => {});
    }
    throw error;
  } finally {
    if (client) await close(client);
  }
}

/** Runs once, prints exactly one line and returns the exit code. */
async function runAndReport(connectionString, options) {
  try {
    const { requests, events, cutoff } = await runOnce(
      connectionString,
      options,
    );
    const action = options.dryRun ? "dry run" : "deleted";
    console.log(
      `purge: ${action} requests=${requests} events=${events} cutoff=${cutoff.toISOString()}`,
    );
    return 0;
  } catch (error) {
    if (error instanceof GuardError) {
      console.error(
        "purge: refused, cutoff is later than the 24-month retention floor",
      );
      return 2;
    }
    console.error(`purge: failed ${safeErrorCode(error)}`);
    return 1;
  }
}

/** Runs now, then daily (hourly after a failure) until SIGTERM/SIGINT. */
function runRepeatedly(run) {
  let timer;
  let running = false;
  let stopping = false;

  const tick = async () => {
    running = true;
    const exitCode = await run();
    running = false;
    if (stopping) process.exit(0);
    timer = setTimeout(tick, exitCode === 0 ? NEXT_RUN_MS : RETRY_MS);
  };
  const stop = () => {
    stopping = true;
    // A run in progress finishes its transaction first; tick() then exits.
    if (running) return;
    clearTimeout(timer);
    process.exit(0);
  };

  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  void tick();
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set");
    process.exitCode = 2;
    return;
  }

  let options;
  try {
    options = parsePurgeArgs(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }

  if (options.repeat) {
    runRepeatedly(() => runAndReport(connectionString, options));
  } else {
    process.exitCode = await runAndReport(connectionString, options);
  }
}

// Importing this module must never start a purge.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
