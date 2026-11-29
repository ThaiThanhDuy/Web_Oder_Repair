import { describe, expect, it } from "vitest";
import { normalizeVnPhone } from "./phone";

describe("normalizeVnPhone with pasted and hostile input", () => {
  it.each([
    ["non-breaking spaces", "0912 345 678"],
    ["narrow no-break spaces", "+84 912 345 678"],
    ["a trailing line break", "0912345678\r\n"],
  ])("accepts %s", (_name, input) => {
    expect(normalizeVnPhone(input)).toBe("+84912345678");
  });

  it.each([
    ["full-width digits", "０９１２３４５６７８"],
    ["a second number", "0912345678, 0987654321"],
    ["separators only", " .-() "],
    ["a bare plus country code", "+84"],
    ["the 00 international prefix", "0084912345678"],
    ["a very long digit string", `0${"9".repeat(10_000)}`],
  ])("rejects %s", (_name, input) => {
    expect(normalizeVnPhone(input)).toBeNull();
  });

  it("is stable when given its own output", () => {
    for (const input of ["0912 345 678", "02438123456"]) {
      const once = normalizeVnPhone(input)!;

      expect(normalizeVnPhone(once)).toBe(once);
    }
  });
});
