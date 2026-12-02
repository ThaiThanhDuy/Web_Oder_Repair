import { describe, expect, it } from "vitest";
import {
  USERNAME_PATTERN,
  cleanDisplayName,
  isValidUsername,
  normalizeUsername,
} from "./staff-names.mjs";

describe("normalizeUsername", () => {
  it("trims and lower-cases", () => {
    expect(normalizeUsername(" Tho.An ")).toBe("tho.an");
  });

  it("composes to NFC", () => {
    expect(normalizeUsername("é")).toBe("é");
  });
});

describe("isValidUsername", () => {
  it.each(["tho.an", "a_b-c", "abc", "a".repeat(32), "user01"])(
    "accepts %s",
    (name) => {
      expect(isValidUsername(name)).toBe(true);
    },
  );

  it.each([
    "ab",
    "a".repeat(33),
    "Tho.An",
    "thợ.an",
    "tho an",
    "tho@an",
    "",
    "abc\n",
  ])("rejects %j", (name) => {
    expect(isValidUsername(name)).toBe(false);
  });

  it("exports the pattern", () => {
    expect(USERNAME_PATTERN.test("abc")).toBe(true);
  });
});

describe("cleanDisplayName", () => {
  it("keeps Vietnamese letters and trims", () => {
    expect(cleanDisplayName("  Nguyễn Văn Thợ ")).toBe("Nguyễn Văn Thợ");
  });

  it("composes to NFC", () => {
    expect(cleanDisplayName("Thọ")).toBe("Thọ".normalize("NFC"));
  });

  it("collapses runs of spaces", () => {
    expect(cleanDisplayName("An    Binh")).toBe("An Binh");
  });

  it("removes control characters", () => {
    expect(cleanDisplayName("An\u0000\u0007 \tBinh\n")).toBe("An Binh");
  });

  it("removes bidi controls", () => {
    expect(cleanDisplayName("An‮evil‬ ⁦x⁩")).toBe("Anevil x");
  });

  it("is null when empty after cleaning", () => {
    expect(cleanDisplayName("")).toBeNull();
    expect(cleanDisplayName("  ‮ \u0000 ")).toBeNull();
  });

  it("allows 60 and rejects 61 UTF-16 units", () => {
    expect(cleanDisplayName("a".repeat(60))).toBe("a".repeat(60));
    expect(cleanDisplayName("a".repeat(61))).toBeNull();
  });
});
