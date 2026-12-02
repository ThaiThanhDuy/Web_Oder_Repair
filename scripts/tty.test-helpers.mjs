// Fakes for the terminal tests: a TTY that delivers data only while flowing
// (like a paused stream) and a writable that keeps what it was given.
import { EventEmitter } from "node:events";
import { expect, vi } from "vitest";

export function fakeTty({ isTTY = true } = {}) {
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

export function sink() {
  const stream = {
    text: "",
    write(chunk) {
      stream.text += chunk;
      return true;
    },
  };
  return stream;
}

export function expectRestored(input) {
  expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  expect(input.pause).toHaveBeenCalled();
  for (const event of ["data", "end", "error"]) {
    expect(input.listenerCount(event)).toBe(0);
  }
}

/**
 * A stderr that answers each prompt (a write ending in ": ") with the next
 * entry of `answers`, typed on `input` after the reader has subscribed.
 */
export function answeringStderr(input, answers) {
  const stderr = sink();
  const write = stderr.write;
  stderr.write = (chunk) => {
    write(chunk);
    if (chunk.endsWith(": ")) {
      queueMicrotask(() => input.type(answers.shift()));
    }
    return true;
  };
  return stderr;
}
