import { describe, expect, it } from "vitest";
import { telHref, zaloHref } from "./contact";

describe("telHref", () => {
  it("builds a tel: link from an E.164 number", () => {
    expect(telHref("+84900000000")).toBe("tel:+84900000000");
  });
});

describe("zaloHref", () => {
  it("builds a zalo.me link from the Zalo phone number", () => {
    expect(zaloHref("0900000000")).toBe("https://zalo.me/0900000000");
  });
});
