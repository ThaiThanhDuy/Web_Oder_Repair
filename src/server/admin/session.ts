import "server-only";
import { createHash, randomBytes } from "node:crypto";

export const SESSION_ABSOLUTE_DAYS = 30;
export const SESSION_IDLE_DAYS = 7;
export const SESSION_TOUCH_MINUTES = 60;

const TOKEN_BYTES = 32;
// 32 bytes in unpadded base64url.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const COOKIE_MAX_AGE_SECONDS = SESSION_ABSOLUTE_DAYS * 24 * 60 * 60;

export function newSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Only this hash is stored, so a leaked table holds no usable token. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

export function sessionCookie(nodeEnv: string): {
  name: "__Host-admin_session" | "admin_session";
  options: {
    httpOnly: true;
    secure: boolean;
    sameSite: "lax";
    path: "/";
    maxAge: number;
  };
} {
  // `__Host-` requires Secure, which `next dev` on plain http cannot rely on.
  const secure = nodeEnv === "production";
  return {
    name: secure ? "__Host-admin_session" : "admin_session",
    options: {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE_SECONDS,
    },
  };
}
