import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAdminConfig } from "./config";
import { hashSessionToken, isWellFormedToken, sessionCookie } from "./session";
import {
  createSessionRow,
  deleteAllSessions,
  deleteSession,
  findValidSession,
} from "./sessions-repo";

// There is no layout or proxy check: every admin page and Server Action calls
// requireAdmin() itself. The exception is logout, where endAdminSession() does
// the check. Repository errors arrive already stripped to a code.

const LOGIN_PATH = "/admin/dang-nhap";

export type AdminSession = { tokenHash: string };

type CookieJar = Awaited<ReturnType<typeof cookies>>;

/** The hash of a well-formed session cookie, else null. */
function readTokenHash(jar: CookieJar): string | null {
  const { name } = sessionCookie(process.env.NODE_ENV);
  const token = jar.get(name)?.value;
  return token !== undefined && isWellFormedToken(token)
    ? hashSessionToken(token)
    : null;
}

/** The current session or null. Cached for the duration of one request. */
export const getAdminSession: () => Promise<AdminSession | null> = cache(
  async () => {
    // Read the cookies first: that is what keeps a caller dynamic.
    const tokenHash = readTokenHash(await cookies());
    if (tokenHash === null) return null;

    const config = getAdminConfig();
    if (!config.configured) return null;

    const valid = await findValidSession(tokenHash, config.credentialTag);
    return valid ? { tokenHash } : null;
  },
);

/** The current session, or a redirect to the login page. */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) redirect(LOGIN_PATH);
  return session;
}

/** Server Actions only. `token` must be new: never one sent by the client. */
export async function startAdminSession(token: string): Promise<void> {
  const config = getAdminConfig();
  if (!config.configured) throw new Error("admin: not configured");

  await createSessionRow(hashSessionToken(token), config.credentialTag);
  const { name, options } = sessionCookie(process.env.NODE_ENV);
  (await cookies()).set(name, token, options);
}

/**
 * Server Actions only; safe for any caller. Rows are deleted only for a live
 * session. Without one (dead or missing) the table is not written and only the
 * cookie is cleared. If the session lookup fails, nothing changes.
 */
export async function endAdminSession(scope: "current" | "all"): Promise<void> {
  // The only thing that may authorise a delete: never trust the cookie alone.
  const session = await getAdminSession();
  if (session) {
    if (scope === "all") await deleteAllSessions();
    else await deleteSession(session.tokenHash);
  }

  // Not delete(name): that omits Secure, and a browser ignores any Set-Cookie
  // for a `__Host-` name without it, so the cookie would survive logout.
  const { name, options } = sessionCookie(process.env.NODE_ENV);
  const { httpOnly, secure, sameSite, path } = options;
  (await cookies()).delete({ name, httpOnly, secure, sameSite, path });
}
