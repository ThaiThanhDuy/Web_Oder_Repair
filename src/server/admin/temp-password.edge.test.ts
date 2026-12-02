import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPasswordPolicy } from "./password";
import { TEMP_PASSWORD_ALPHABET, generateTempPassword } from "./temp-password";

afterEach(() => vi.restoreAllMocks());

/** A fake generator that hands out the alphabet indexes in `indexes`, then 0. */
function script(indexes: number[]) {
  const draws: number[] = [];
  const rand = (max: number) => {
    draws.push(max);
    return indexes[draws.length - 1] ?? 0;
  };
  return { rand, draws };
}

describe("generateTempPassword edge cases", () => {
  it("asks for an index below the alphabet size, 16 times per candidate", () => {
    // 0..15 gives 16 different letters: accepted at once.
    const { rand, draws } = script(Array.from({ length: 16 }, (_, i) => i));

    const password = generateTempPassword(rand);

    expect(draws).toHaveLength(16);
    expect(new Set(draws)).toEqual(new Set([TEMP_PASSWORD_ALPHABET.length]));
    expect(TEMP_PASSWORD_ALPHABET).toHaveLength(31);
    expect(password).toBe(
      `${TEMP_PASSWORD_ALPHABET.slice(0, 4)}-${TEMP_PASSWORD_ALPHABET.slice(4, 8)}-${TEMP_PASSWORD_ALPHABET.slice(8, 12)}-${TEMP_PASSWORD_ALPHABET.slice(12, 16)}`,
    );
  });

  it("maps the first and the last index to the first and the last letter", () => {
    const { rand } = script([
      0, 30, 1, 29, 2, 28, 3, 27, 4, 26, 5, 25, 6, 24, 7, 23,
    ]);
    const password = generateTempPassword(rand).replaceAll("-", "");
    expect(password[0]).toBe("a");
    expect(password[1]).toBe("9");
  });

  // The policy sees the grouped text, so the hyphens count as one more
  // different character: 5 letters are enough for 6 different characters.
  it("accepts a candidate whose letters and hyphen make exactly 6 different characters", () => {
    const five = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0];
    const { rand, draws } = script(five);
    const password = generateTempPassword(rand);

    expect(draws).toHaveLength(16);
    expect(new Set(password).size).toBe(6);
    expect(checkPasswordPolicy(password)).toBeNull();
  });

  it("rejects a candidate with 5 different characters and draws again", () => {
    const four = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3];
    const next = Array.from({ length: 16 }, (_, i) => i + 7);
    const { rand, draws } = script([...four, ...next]);

    const password = generateTempPassword(rand);

    expect(draws).toHaveLength(32);
    expect(checkPasswordPolicy(password)).toBeNull();
    expect(password).toBe(
      [7, 11, 15, 19]
        .map((i) => TEMP_PASSWORD_ALPHABET.slice(i, i + 4))
        .join("-"),
    );
  });

  it("never uses Math.random", () => {
    const spy = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random must not be used for secrets");
    });
    expect(() => generateTempPassword()).not.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });

  it("reaches every letter of the alphabet and never repeats", () => {
    const seen = new Set<string>();
    const all = new Set<string>();
    for (let i = 0; i < 400; i += 1) {
      const password = generateTempPassword();
      expect(all.has(password)).toBe(false);
      all.add(password);
      for (const char of password.replaceAll("-", "")) seen.add(char);
    }
    expect([...seen].sort().join("")).toBe(
      [...TEMP_PASSWORD_ALPHABET].sort().join(""),
    );
  });

  it("is never confusable: no upper case, no space, no look-alike letters", () => {
    for (let i = 0; i < 100; i += 1) {
      expect(generateTempPassword()).toMatch(/^[a-hj-km-np-z2-9-]+$/);
    }
  });
});
