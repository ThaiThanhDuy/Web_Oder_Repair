import { describe, expect, it } from "vitest";
import {
  CancelledError,
  readHiddenLine,
  readVisibleLines,
} from "./tty-input.mjs";
import {
  answeringStderr,
  expectRestored,
  fakeTty,
  sink,
} from "./tty.test-helpers.mjs";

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

describe("readVisibleLines", () => {
  it("asks each prompt in turn and releases the input afterwards", async () => {
    const input = fakeTty();
    const output = answeringStderr(input, ["first\n", "second\n"]);
    const answers = readVisibleLines(input, output, ["One: ", "Two: "]);

    await expect(answers).resolves.toEqual(["first", "second"]);
    expect(output.text).toBe("One: Two: ");
    expect(input.listenerCount("data")).toBe(0);
    expect(input.pause).toHaveBeenCalled();
  });

  it("rejects with CancelledError when the input ends", async () => {
    const input = fakeTty();
    const answers = readVisibleLines(input, sink(), ["One: "]);
    queueMicrotask(() => input.emit("end"));

    await expect(answers).rejects.toBeInstanceOf(CancelledError);
    expect(input.listenerCount("data")).toBe(0);
  });
});
