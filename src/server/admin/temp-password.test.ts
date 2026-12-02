import { describe, expect, it } from "vitest";
import { checkPasswordPolicy } from "./password";
import { TEMP_PASSWORD_ALPHABET, generateTempPassword } from "./temp-password";

describe("generateTempPassword", () => {
  it("has four groups of four", () => {
    expect(generateTempPassword()).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  });

  it("passes the password policy", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(checkPasswordPolicy(generateTempPassword())).toBeNull();
    }
  });

  it("uses only the alphabet", () => {
    const allowed = new Set(`${TEMP_PASSWORD_ALPHABET}-`);
    for (let i = 0; i < 50; i += 1) {
      for (const char of generateTempPassword()) {
        expect(allowed.has(char)).toBe(true);
      }
    }
  });

  it("leaves out look-alike characters", () => {
    expect(TEMP_PASSWORD_ALPHABET).not.toMatch(/[ilo01]/);
  });

  it("generates again when the first value is too simple", () => {
    let calls = 0;
    // The first 16 draws give "aaaa-aaaa-aaaa-aaaa", then a sequence.
    const rand = (max: number) => {
      calls += 1;
      return calls <= 16 ? 0 : (calls - 17) % max;
    };

    const password = generateTempPassword(rand);

    expect(calls).toBe(32);
    expect(password).not.toBe("aaaa-aaaa-aaaa-aaaa");
    expect(checkPasswordPolicy(password)).toBeNull();
  });
});
