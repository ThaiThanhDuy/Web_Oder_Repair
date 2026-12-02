import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const DEVICE_COOKIE_DAYS = 180;

const DAY_SECONDS = 24 * 60 * 60;
const KEY_CONTEXT = "staff-device-cookie-v1";
// "v1.<10-digit expiry in unix seconds>.<32-byte HMAC in unpadded base64url>".
const TOKEN_PATTERN = /^v1\.(\d{10})\.([A-Za-z0-9_-]{43})$/;

/**
 * A browser that logged in once is "known" for that username. The cookie
 * authenticates nothing; it only exempts the username from the account and
 * global login limits on this browser.
 */
export function deviceCookie(nodeEnv: string): {
  name: "__Host-staff_device" | "staff_device";
  options: {
    httpOnly: true;
    secure: boolean;
    sameSite: "strict";
    path: "/";
    maxAge: number;
  };
} {
  // `__Host-` requires Secure, which `next dev` on plain http cannot rely on.
  const secure = nodeEnv === "production";
  return {
    name: secure ? "__Host-staff_device" : "staff_device",
    options: {
      httpOnly: true,
      secure,
      sameSite: "strict",
      path: "/",
      maxAge: DEVICE_COOKIE_DAYS * DAY_SECONDS,
    },
  };
}

// Domain-separated from the form-token use of the same secret.
function macFor(secret: string, expSeconds: string, username: string): Buffer {
  const key = createHmac("sha256", secret).update(KEY_CONTEXT).digest();
  return createHmac("sha256", key)
    .update(`v1.${expSeconds}.${username}`)
    .digest();
}

export function signDeviceToken(
  username: string,
  nowMs: number,
  secret: string,
): string {
  const exp = String(
    Math.floor(nowMs / 1000) + DEVICE_COOKIE_DAYS * DAY_SECONDS,
  ).padStart(10, "0");
  return `v1.${exp}.${macFor(secret, exp, username).toString("base64url")}`;
}

/** Strict format, not expired, constant-time compare. Never throws. */
export function verifyDeviceToken(
  value: string | undefined,
  username: string,
  nowMs: number,
  secret: string,
): boolean {
  try {
    if (typeof value !== "string") return false;
    const match = TOKEN_PATTERN.exec(value);
    if (!match) return false;
    const [, exp = "", mac = ""] = match;
    if (Number(exp) * 1000 <= nowMs) return false;
    const given = Buffer.from(mac, "base64url");
    const expected = macFor(secret, exp, username);
    return given.length === expected.length && timingSafeEqual(given, expected);
  } catch {
    return false;
  }
}
