import { describe, expect, it } from "vitest";
import { normalizeVnPhone } from "./phone";

describe("normalizeVnPhone", () => {
  it.each([
    ["0912 345 678", "+84912345678"],
    ["+84 912.345.678", "+84912345678"],
    ["84912345678", "+84912345678"],
    ["02438123456", "+842438123456"],
  ])("accepts %j", (input, expected) => {
    expect(normalizeVnPhone(input)).toBe(expected);
  });

  it.each([
    ["(091) 234-5678", "+84912345678"],
    ["  0912345678\t", "+84912345678"],
    ["+842438123456", "+842438123456"],
    ["0312345678", "+84312345678"],
    ["0512345678", "+84512345678"],
    ["0712345678", "+84712345678"],
    ["0812345678", "+84812345678"],
  ])("accepts separators and every prefix: %j", (input, expected) => {
    expect(normalizeVnPhone(input)).toBe(expected);
  });

  it.each(["091234567", "0112345678", "abc", ""])("rejects %j", (input) => {
    expect(normalizeVnPhone(input)).toBeNull();
  });

  it.each([
    "09123456789", // mobile too long
    "0243812345", // landline too short
    "024381234567", // landline too long
    "912345678", // no prefix
    "842438123456", // bare 84 must be 11 digits
    "+840912345678", // country code plus trunk 0
    "+1 912 345 678", // foreign country code
    "0912345678a",
    "0912+345678",
    "0912/345/678",
  ])("rejects malformed input %j", (input) => {
    expect(normalizeVnPhone(input)).toBeNull();
  });
});
