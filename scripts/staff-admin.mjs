// Bootstrap CLI for the admin account, used by `npm run staff:admin` and the
// `migrate` container. Creates the account, or resets it to an enabled admin
// with a new password. Identity and password are only ever read from a
// terminal (the password with echo off): never from arguments, env or a pipe.
// Output never carries the password, a hash or an error object. stdout stays
// empty.
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PASSWORD_MIN_DISTINCT,
  argon2Available,
  checkPasswordPolicy,
  hashAdminPassword,
} from "./admin-password-core.mjs";
import { safeErrorCode } from "./purge-core.mjs";
import {
  cleanDisplayName,
  isValidUsername,
  normalizeUsername,
} from "./staff-names.mjs";
import { upsertAdminAccount } from "./staff-admin-core.mjs";
import {
  CancelledError,
  readHiddenLine,
  readVisibleLines,
} from "./tty-input.mjs";

const USAGE =
  "usage: staff-admin.mjs (no arguments; you will be asked for the account details)";
const CONNECTION_TIMEOUT_MS = 10_000;
const CLOSE_TIMEOUT_MS = 5_000;

/** @param {string} url */
function createClient(url) {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    lock_timeout: 10_000,
    statement_timeout: 30_000,
    idle_in_transaction_session_timeout: 60_000,
    query_timeout: 40_000,
  });
  // A dropped connection also rejects the pending query; without a listener
  // node would crash and print the whole error object.
  client.on("error", () => {});
  return client;
}

/** end() waits for the server to hang up; after the limit the socket is dropped. */
async function close(client) {
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      client.connection?.stream?.destroy();
      resolve();
    }, CLOSE_TIMEOUT_MS);
  });
  await Promise.race([client.end().catch(() => {}), deadline]);
  clearTimeout(timer);
}

/**
 * @param {string[]} argv arguments after the script name
 * @param {{ input: NodeJS.ReadStream, stdout: NodeJS.WritableStream,
 *   stderr: NodeJS.WritableStream, env?: Record<string, string | undefined>,
 *   createClient?: (url: string) => any }} io
 * @returns {Promise<number>} the exit code
 */
export async function main(
  argv,
  { input, stderr, env = process.env, createClient: connect = createClient },
) {
  const fail = (/** @type {string} */ message, code = 1) => {
    stderr.write(`${message}\n`);
    return code;
  };

  // The arguments are not repeated back: one of them may be a password.
  if (argv.length > 0) return fail(USAGE, 2);
  if (!input.isTTY) {
    return fail("staff-admin: run this in an interactive terminal", 2);
  }
  const databaseUrl = env.DATABASE_URL ?? "";
  if (databaseUrl.trim() === "") {
    return fail("staff-admin: DATABASE_URL is not set", 2);
  }
  if (!argon2Available()) {
    return fail("staff-admin: this Node has no argon2 (24.7 or newer needed)");
  }

  let username;
  let displayName;
  let passwordHash;
  try {
    const [rawUsername = "", rawName = ""] = await readVisibleLines(
      input,
      stderr,
      ["Username: ", "Display name: "],
    );
    const password = await readHiddenLine(input, stderr, "New password: ");
    const repeated = await readHiddenLine(input, stderr, "Repeat password: ");

    username = normalizeUsername(rawUsername);
    if (!isValidUsername(username)) {
      return fail(
        "staff-admin: username must be 3-32 characters a-z 0-9 . _ -",
      );
    }
    const cleanedName = cleanDisplayName(rawName);
    if (cleanedName === null) {
      return fail("staff-admin: display name must be 1-60 characters");
    }
    displayName = cleanedName;
    if (password !== repeated)
      return fail("staff-admin: passwords do not match");
    if (checkPasswordPolicy(password)) {
      return fail(
        `staff-admin: password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters with at least ${PASSWORD_MIN_DISTINCT} different characters`,
      );
    }
    passwordHash = await hashAdminPassword(password);
  } catch (error) {
    if (error instanceof CancelledError) return fail("", 130);
    return fail("staff-admin: failed");
  }

  let client;
  let began = false;
  try {
    // Inside try: a bad URL throws here with the URL attached to the error.
    client = connect(databaseUrl);
    await client.connect();
    await client.query("begin");
    began = true;
    const outcome = await upsertAdminAccount(client, {
      username,
      displayName,
      passwordHash,
    });
    await client.query("commit");
    began = false;
    stderr.write(
      outcome === "created"
        ? "staff-admin: admin account created\n"
        : "staff-admin: admin account updated (its sessions were ended)\n",
    );
    return 0;
  } catch (error) {
    if (began) {
      await client
        .query({ text: "rollback", query_timeout: CLOSE_TIMEOUT_MS })
        .catch(() => {});
    }
    return fail(`staff-admin: failed (${safeErrorCode(error)})`);
  } finally {
    if (client) await close(client);
  }
}

// Importing this module must never prompt.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), {
    input: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
  });
}
