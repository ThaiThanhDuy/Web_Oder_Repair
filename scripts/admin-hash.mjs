// Prints the ADMIN_PASSWORD_HASH line for the env file, used by
// `npm run admin:hash` and the `migrate` container. The password is only ever
// read from a terminal with echo off: never from arguments, env or a pipe.
// Output never carries the password or an error object.
import { fileURLToPath } from "node:url";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  argon2Available,
  checkPasswordPolicy,
  hashAdminPassword,
} from "./admin-password-core.mjs";

const USAGE =
  "usage: admin-hash.mjs (no arguments; you will be asked for the password)";

const ENTER = new Set(["\r", "\n"]);
const BACKSPACE = new Set(["\x7f", "\b"]);
const CTRL_C = "\x03";
const CTRL_D = "\x04";
const ESCAPE = "\x1b";

class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

/**
 * Reads one line in raw mode without echoing it. Rejects on Ctrl-C, on Ctrl-D
 * with nothing typed, and if the input ends or fails. What follows Enter in the
 * same chunk is dropped.
 * @param {NodeJS.ReadStream} input a TTY
 * @param {NodeJS.WritableStream} output gets the prompt and the final newline
 * @param {string} prompt
 * @returns {Promise<string>}
 */
export function readHiddenLine(input, output, prompt) {
  return new Promise((resolve, reject) => {
    /** @type {string[]} one entry per code point */
    const typed = [];

    const finish = () => {
      input.off("data", onData);
      input.off("end", onClose);
      input.off("error", onClose);
      input.setRawMode(false);
      input.pause();
    };
    const cancel = () => {
      finish();
      reject(new CancelledError());
    };
    const onClose = () => cancel();
    const onData = (/** @type {string} */ chunk) => {
      // Arrow and function keys: they must not become part of the password.
      if (chunk.startsWith(ESCAPE)) return;
      for (const char of chunk) {
        if (ENTER.has(char)) {
          finish();
          output.write("\n");
          resolve(typed.join(""));
          return;
        }
        if (char === CTRL_C || (char === CTRL_D && typed.length === 0)) {
          cancel();
          return;
        }
        if (BACKSPACE.has(char)) typed.pop();
        // Other control characters cannot be typed into the login form.
        else if (char >= " ") typed.push(char);
      }
    };

    output.write(prompt);
    input.setRawMode(true);
    input.setEncoding("utf8");
    input.on("data", onData);
    input.on("end", onClose);
    input.on("error", onClose);
    // The previous call paused the stream; a new listener does not resume it.
    input.resume();
  });
}

/**
 * @param {string[]} argv arguments after the script name
 * @param {{ input: NodeJS.ReadStream, stdout: NodeJS.WritableStream,
 *   stderr: NodeJS.WritableStream }} io
 * @returns {Promise<number>} the exit code
 */
export async function main(argv, { input, stdout, stderr }) {
  const fail = (/** @type {string} */ message, code = 1) => {
    stderr.write(`${message}\n`);
    return code;
  };

  // The arguments are not repeated back: one of them may be a password.
  if (argv.length > 0) return fail(USAGE, 2);
  if (!input.isTTY) {
    return fail("admin-hash: run this in an interactive terminal", 2);
  }
  if (!argon2Available()) {
    return fail("admin-hash: this Node has no argon2 (24.7 or newer needed)");
  }

  try {
    const password = await readHiddenLine(
      input,
      stderr,
      "New admin password: ",
    );
    const repeated = await readHiddenLine(input, stderr, "Repeat password: ");
    if (password !== repeated) {
      return fail("admin-hash: passwords do not match");
    }
    if (checkPasswordPolicy(password)) {
      return fail(
        `admin-hash: password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters`,
      );
    }
    stdout.write(`ADMIN_PASSWORD_HASH=${await hashAdminPassword(password)}\n`);
    stderr.write(
      "Add this line and ADMIN_USERNAME=<name> to the env file, then restart the app.\n",
    );
    return 0;
  } catch (error) {
    if (error instanceof CancelledError) return fail("", 130);
    return fail("admin-hash: failed");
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
