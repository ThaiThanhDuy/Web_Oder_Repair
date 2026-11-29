import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/server/env";

export const FORM_MIN_AGE_MS = 3_000;
export const FORM_MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** How far ahead of `nowMs` an issue time may be before the token is rejected. */
const MAX_FUTURE_SKEW_MS = 60_000;

const TOKEN_PATTERN = /^(\d{1,15})\.([A-Za-z0-9_-]+)$/;

function sign(issuedAt: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`form:v1:${issuedAt}`)
    .digest("base64url");
}

/** `"<issuedAtMs>.<base64url HMAC-SHA256>"`. */
export function createFormToken(issuedAtMs: number, secret: string): string {
  return `${issuedAtMs}.${sign(String(issuedAtMs), secret)}`;
}

export function checkFormToken(
  token: string | null,
  nowMs: number,
  secret: string,
): "ok" | "too_fast" | "expired" | "invalid" {
  const match = token === null ? null : TOKEN_PATTERN.exec(token);
  if (!match) return "invalid";
  const [, issuedAt = "", signature = ""] = match;

  // Compare the encoded text: decoding would accept several spellings of the
  // same bytes. timingSafeEqual throws on unequal lengths, so check first.
  const expected = Buffer.from(sign(issuedAt, secret));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return "invalid";
  }

  const ageMs = nowMs - Number(issuedAt);
  if (ageMs < -MAX_FUTURE_SKEW_MS) return "invalid";
  if (ageMs < FORM_MIN_AGE_MS) return "too_fast";
  if (ageMs > FORM_MAX_AGE_MS) return "expired";
  return "ok";
}

export function issueFormToken(): string {
  return createFormToken(Date.now(), getServerEnv().FORM_TOKEN_SECRET);
}
