import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { main, readHiddenLine } from "./admin-hash.mjs";
import { parseAdminHash, verifyAdminPassword } from "./admin-password-core.mjs";

const CLI_PATH = fileURLToPath(new URL("./admin-hash.mjs", import.meta.url));
const PASSWORD = "throwaway-test-password";

/** Delivers data only while flowing, like a paused stream. */
function fakeTty({ isTTY = true } = {}) {
  const input = new EventEmitter();
  let flowing = false;
  return Object.assign(input, {
    isTTY,
    setRawMode: vi.fn(),
    setEncoding: vi.fn(),
    resume: vi.fn(() => {
      flowing = true;
    }),
    pause: vi.fn(() => {
      flowing = false;
    }),
    type(...chunks) {
      for (const chunk of chunks) {
        if (flowing) input.emit("data", chunk);
      }
    },
  });
}

function sink() {
  const stream = {
    text: "",
    write(chunk) {
      stream.text += chunk;
      return true;
    },
  };
  return stream;
}

function expectRestored(input) {
  expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  expect(input.pause).toHaveBeenCalled();
  for (const event of ["data", "end", "error"]) {
    expect(input.listenerCount(event)).toBe(0);
  }
}

describe("readHiddenLine", () => {
  async function read(...chunks) {
    const input = fakeTty();
    const output = sink();
    const line = readHiddenLine(input, output, "Prompt: ");
    input.type(...chunks);
    return { input, output, line: await line };
  }

  it.each(["\r", "\n"])(
    "collects typed characters until %j without echoing them",
    async (enter) => {
      const { input, output, line } = await read("s", "e", "c", enter);

      expect(line).toBe("sec");
      expect(output.text).toBe("Prompt: \n");
      expect(input.setEncoding).toHaveBeenCalledWith("utf8");
      expectRestored(input);
    },
  );

  it("takes a pasted chunk and drops what follows Enter", async () => {
    const { input, output, line } = await read("pasted secret\r\nmore");

    expect(line).toBe("pasted secret");
    expect(output.text).toBe("Prompt: \n");
    expectRestored(input);
  });

  it.each(["\x7f", "\b"])(
    "removes the last code point on %j",
    async (backspace) => {
      const { line } = await read("mậ", backspace, "ật😀", backspace, "\r");

      expect(line).toBe("mật");
    },
  );

  it("ignores backspace on empty input, arrow keys and control keys", async () => {
    const { line } = await read("\x7f", "a", "\x1b[D", "\t", "\x04", "b\r");

    expect(line).toBe("ab");
  });

  it.each([
    ["Ctrl-C", ["abc", "\x03"]],
    ["Ctrl-D on empty input", ["\x04"]],
  ])("rejects on %s and restores the terminal", async (_name, chunks) => {
    const input = fakeTty();
    const output = sink();
    const line = readHiddenLine(input, output, "Prompt: ");
    input.type(...chunks);

    await expect(line).rejects.toThrow(/^cancelled$/);
    expect(output.text).toBe("Prompt: ");
    expectRestored(input);
  });

  it.each(["end", "error"])(
    "rejects and restores the terminal on input %s",
    async (event) => {
      const input = fakeTty();
      const line = readHiddenLine(input, sink(), "Prompt: ");
      input.emit(event, new Error("gone"));

      await expect(line).rejects.toThrow(/^cancelled$/);
      expectRestored(input);
    },
  );
});

describe("main", () => {
  /** Answers each prompt with the next entry. */
  async function run(...answers) {
    const input = fakeTty();
    const stdout = sink();
    const stderr = sink();
    const write = stderr.write;
    stderr.write = (chunk) => {
      write(chunk);
      if (chunk.endsWith(": ")) {
        // After readHiddenLine has finished subscribing.
        queueMicrotask(() => input.type(answers.shift()));
      }
      return true;
    };
    const code = await main([], { input, stdout, stderr });
    return { code, stdout: stdout.text, stderr: stderr.text };
  }

  it("prints only the hash line on stdout", async () => {
    const result = await run(`${PASSWORD}\r`, `${PASSWORD}\r`);

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^ADMIN_PASSWORD_HASH=[A-Za-z0-9._-]+\n$/);
    expect(result.stderr).toBe(
      "New admin password: \nRepeat password: \nAdd this line and ADMIN_USERNAME=<name> to the env file, then restart the app.\n",
    );
    const value = result.stdout.trim().slice("ADMIN_PASSWORD_HASH=".length);
    await expect(
      verifyAdminPassword(PASSWORD, parseAdminHash(value)),
    ).resolves.toBe(true);
  });

  it.each([
    [
      "different passwords",
      [`${PASSWORD}\r`, "throwaway-other-password\r"],
      "admin-hash: passwords do not match",
    ],
    [
      "a short password",
      ["too-short\r", "too-short\r"],
      "admin-hash: password must be 12-128 characters",
    ],
    [
      "a long password",
      [`${"x".repeat(129)}\r`, `${"x".repeat(129)}\r`],
      "admin-hash: password must be 12-128 characters",
    ],
  ])("exits 1 for %s", async (_name, answers, message) => {
    const result = await run(...answers);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: `New admin password: \nRepeat password: \n${message}\n`,
    });
  });

  it("exits 130 when cancelled", async () => {
    const result = await run("\x03");

    expect(result.code).toBe(130);
    expect(result.stdout).toBe("");
  });
});

describe("admin-hash.mjs process", () => {
  const runCli = (args, input) =>
    spawnSync(process.execPath, [CLI_PATH, ...args], {
      input,
      encoding: "utf8",
      timeout: 20_000,
    });

  it("refuses arguments without repeating them", () => {
    const result = runCli([PASSWORD], "");

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "usage: admin-hash.mjs (no arguments; you will be asked for the password)\n",
    );
  });

  it("refuses a piped stdin and prints no hash", () => {
    const result = runCli([], `${PASSWORD}\n${PASSWORD}\n`);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "admin-hash: run this in an interactive terminal\n",
    );
  });
});
