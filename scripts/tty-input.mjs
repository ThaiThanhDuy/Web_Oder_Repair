// Terminal input for the staff CLI: visible lines and hidden (password) lines.
// Secrets are only ever read from a terminal with echo off: never from
// arguments, env or a pipe. Plain ESM; nothing here logs.
import readline from "node:readline/promises";

const ENTER = new Set(["\r", "\n"]);
const BACKSPACE = new Set(["\x7f", "\b"]);
const CTRL_C = "\x03";
const CTRL_D = "\x04";
const ESCAPE = "\x1b";

export class CancelledError extends Error {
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
 * Asks visible questions one after another with one readline interface, then
 * closes it so that the hidden prompts own the terminal. Rejects with
 * CancelledError on Ctrl-C, Ctrl-D or the end of the input.
 * @param {NodeJS.ReadStream} input a TTY
 * @param {NodeJS.WritableStream} output gets the prompts
 * @param {string[]} prompts
 * @returns {Promise<string[]>} one answer per prompt
 */
export async function readVisibleLines(input, output, prompts) {
  const rl = readline.createInterface({ input, output });
  const closed = new Promise((_resolve, reject) => {
    rl.once("close", () => reject(new CancelledError()));
  });
  // Only observed through the race below.
  closed.catch(() => {});
  try {
    /** @type {string[]} */
    const answers = [];
    for (const prompt of prompts) {
      const question = rl.question(prompt).catch(() => {
        throw new CancelledError();
      });
      answers.push(await Promise.race([question, closed]));
    }
    return answers;
  } finally {
    rl.close();
  }
}
