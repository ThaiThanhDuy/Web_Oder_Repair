import { describe, expect, it } from "vitest";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PASSWORD_MIN_DISTINCT,
  checkPasswordPolicy,
} from "./admin-password-core.mjs";

// Boundaries of decision 11 (12-128 characters, at least 6 different ones,
// counted after NFC). The cases in admin-password-core.test.mjs use inputs
// whose NFD form is also too simple, so they cannot tell NFC from NFD.

/** n characters made of exactly `distinct` different ones. */
const made = (n, distinct, alphabet = "abcdefghijklmnop") =>
  Array.from({ length: n }, (_, i) => alphabet[i % distinct]).join("");

describe("checkPasswordPolicy boundaries", () => {
  it("exports the documented numbers", () => {
    expect([PASSWORD_MIN, PASSWORD_MAX, PASSWORD_MIN_DISTINCT]).toEqual([
      12, 128, 6,
    ]);
  });

  it.each([
    [0, "too_short"],
    [1, "too_short"],
    [11, "too_short"],
    [12, null],
    [13, null],
    [127, null],
    [128, null],
    [129, "too_long"],
    [10_000, "too_long"],
  ])("%i different-enough characters -> %s", (length, expected) => {
    expect(checkPasswordPolicy(made(length, 8))).toBe(expected);
  });

  it.each([
    [1, "too_simple"],
    [2, "too_simple"],
    [5, "too_simple"],
    [6, null],
    [7, null],
  ])("12 characters with %i distinct -> %s", (distinct, expected) => {
    expect(checkPasswordPolicy(made(12, distinct))).toBe(expected);
  });

  it("applies the distinct rule at the maximum length too", () => {
    expect(checkPasswordPolicy(made(128, 5))).toBe("too_simple");
    expect(checkPasswordPolicy(made(128, 6))).toBe(null);
  });

  it("treats upper and lower case as different characters", () => {
    expect(checkPasswordPolicy("aAbBcCaAbBcC")).toBe(null);
    expect(checkPasswordPolicy("aAaAaAaAaAaA")).toBe("too_simple");
  });

  it("counts spaces and punctuation as characters", () => {
    expect(checkPasswordPolicy(" ".repeat(12))).toBe("too_simple");
    expect(checkPasswordPolicy("ab cd-ef.gh  ")).toBe(null);
    expect(checkPasswordPolicy("\t\n\r abcdefgh")).toBe(null);
  });

  it("is not fooled by digit-only or keyboard-run but varied passwords", () => {
    expect(checkPasswordPolicy("123456123456")).toBe(null);
    expect(checkPasswordPolicy("111111222222")).toBe("too_simple");
  });
});

describe("checkPasswordPolicy and Unicode", () => {
  // Five composed letters. Decomposed they are 5 base letters + 1 combining
  // dot = 6 different code points, which would wrongly pass without NFC.
  const FIVE = "ạẹịọụ";

  it("counts distinct characters after NFC, not before", () => {
    const decomposed = FIVE.repeat(3).normalize("NFD");
    expect(new Set(decomposed).size).toBeGreaterThanOrEqual(6);

    expect(checkPasswordPolicy(decomposed)).toBe("too_simple");
    expect(checkPasswordPolicy(FIVE.repeat(3))).toBe("too_simple");
  });

  it("accepts six different composed letters in either form", () => {
    const six = "ạẹịọụỵ".repeat(2);
    expect(checkPasswordPolicy(six)).toBe(null);
    expect(checkPasswordPolicy(six.normalize("NFD"))).toBe(null);
  });

  it("measures the maximum after NFC: 128 composed letters in NFD form are fine", () => {
    const composed = "ạẹịọụỵ".repeat(22).slice(0, 128);
    const decomposed = composed.normalize("NFD");
    expect(composed).toHaveLength(128);
    expect(decomposed.length).toBeGreaterThan(200);

    expect(checkPasswordPolicy(decomposed)).toBe(null);
    expect(checkPasswordPolicy(`${decomposed}ạ`)).toBe("too_long");
  });

  it("measures the minimum after NFC: 12 composed letters in NFD form are enough", () => {
    const composed = "ạẹịọụỵ".repeat(2);
    expect(checkPasswordPolicy(composed.normalize("NFD"))).toBe(null);
    expect(checkPasswordPolicy(composed.slice(0, 11).normalize("NFD"))).toBe(
      "too_short",
    );
  });

  it("counts an astral character once for distinctness (surrogate pairs share a half)", () => {
    // These five emoji all start with the same UTF-16 unit.
    const five = "😀😁😂😃😄";
    expect(checkPasswordPolicy(five.repeat(3))).toBe("too_simple");
    expect(checkPasswordPolicy(`${five}😅`.repeat(2))).toBe(null);
  });

  it("does not throw on lone surrogates or NUL", () => {
    expect(() => checkPasswordPolicy("\ud800".repeat(12))).not.toThrow();
    expect(checkPasswordPolicy("\ud800".repeat(12))).toBe("too_simple");
    expect(
      checkPasswordPolicy("abcdef\u0000\u0000\u0000\u0000\u0000\u0000"),
    ).toBe(null);
  });
});
