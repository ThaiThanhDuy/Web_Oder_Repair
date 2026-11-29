import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkFormToken,
  createFormToken,
  FORM_MAX_AGE_MS,
  FORM_MIN_AGE_MS,
  issueFormToken,
} from "./form-token";

const SECRET = "test-form-token-secret-0123456789abcdef";
const ISSUED_AT = 1_800_000_000_000;
const TOKEN = createFormToken(ISSUED_AT, SECRET);

function checkAtAge(ageMs: number) {
  return checkFormToken(TOKEN, ISSUED_AT + ageMs, SECRET);
}

describe("createFormToken", () => {
  it("is the issue time and a base64url HMAC of the versioned payload", () => {
    const signature = createHmac("sha256", SECRET)
      .update(`form:v1:${ISSUED_AT}`)
      .digest("base64url");

    expect(TOKEN).toBe(`${ISSUED_AT}.${signature}`);
  });
});

describe("checkFormToken", () => {
  it.each([
    [1_000, "too_fast"],
    [FORM_MIN_AGE_MS - 1, "too_fast"],
    [FORM_MIN_AGE_MS, "ok"],
    [FORM_MAX_AGE_MS, "ok"],
    [FORM_MAX_AGE_MS + 1, "expired"],
  ])("returns the right result at age %i ms: %s", (ageMs, expected) => {
    expect(checkAtAge(ageMs)).toBe(expected);
  });

  it("tolerates up to 60 s of future skew, as too_fast", () => {
    expect(checkAtAge(-60_000)).toBe("too_fast");
  });

  it("rejects a token issued more than 60 s in the future", () => {
    expect(checkAtAge(-60_001)).toBe("invalid");
  });

  const [issuedAt = "", signature = ""] = TOKEN.split(".");
  const flipped = (signature.startsWith("A") ? "B" : "A") + signature.slice(1);

  it.each([
    ["null", null],
    ["empty", ""],
    ["garbage", "garbage"],
    ["no signature", `${issuedAt}.`],
    ["no issue time", `.${signature}`],
    ["tampered signature", `${issuedAt}.${flipped}`],
    ["truncated signature", TOKEN.slice(0, -1)],
    ["extended signature", `${TOKEN}A`],
    ["padded signature", `${TOKEN}=`],
    ["multi-byte signature", `${issuedAt}.${"é".repeat(signature.length)}`],
    ["extra segment", `${TOKEN}.x`],
    ["tampered issue time", `${ISSUED_AT - 10_000}.${signature}`],
    ["non-numeric issue time", `1e12.${signature}`],
  ])("returns invalid for %s", (_name, token) => {
    expect(checkFormToken(token, ISSUED_AT + 10_000, SECRET)).toBe("invalid");
  });

  it("rejects a token signed with another secret", () => {
    const foreign = createFormToken(ISSUED_AT, `${SECRET}-other`);

    expect(checkFormToken(foreign, ISSUED_AT + 10_000, SECRET)).toBe("invalid");
  });

  it("reports a forged old token as invalid, not expired", () => {
    expect(
      checkFormToken(`1.${signature}`, ISSUED_AT + FORM_MAX_AGE_MS, SECRET),
    ).toBe("invalid");
  });
});

describe("issueFormToken", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("signs the current time with FORM_TOKEN_SECRET from the env", () => {
    vi.stubEnv("DATABASE_URL", "postgres://app@localhost/app_dev");
    vi.stubEnv("FORM_TOKEN_SECRET", SECRET);
    vi.useFakeTimers();
    vi.setSystemTime(ISSUED_AT);

    expect(issueFormToken()).toBe(TOKEN);
  });
});
