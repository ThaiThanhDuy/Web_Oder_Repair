import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { adminAvailable } from "./config";
import { can, type Permission } from "./permissions";
import { hashSessionToken, isWellFormedToken, sessionCookie } from "./session";
import {
  createSessionRow,
  deleteAccountSessions,
  deleteSession,
  findValidSession,
  type SessionAccount,
} from "./sessions-repo";

// There is no layout or proxy check: every admin page and Server Action calls
// requireAdmin() itself. The exception is logout, where endAdminSession() does
// the check. Repository errors arrive already stripped to a code.

const LOGIN_PATH = "/admin/dang-nhap";
const CHANGE_PASSWORD_PATH = "/admin/doi-mat-khau";

export type AdminSession = { tokenHash: string } & SessionAccount;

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

    if (!adminAvailable()) return null;

    const account = await findValidSession(tokenHash);
    return account ? { tokenHash, ...account } : null;
  },
);

/**
 * The current session, or a redirect: to the login page without one, and to
 * the password change page while the account must change its password.
 */
export async function requireAdmin(
  opts: { allowPasswordChange?: boolean } = {},
): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) redirect(LOGIN_PATH);
  if (session.mustChangePassword && !opts.allowPasswordChange) {
    redirect(CHANGE_PASSWORD_PATH);
  }
  return session;
}

/** Pages only: requireAdmin(), then a 404 unless the role has the permission. */
export async function requirePermission(p: Permission): Promise<AdminSession> {
  const session = await requireAdmin();
  if (!can(session.role, p)) notFound();
  return session;
}

/** Server Actions only. `token` must be new: never one sent by the client. */
export async function startAdminSession(
  accountId: string,
  token: string,
): Promise<void> {
  if (!adminAvailable()) throw new Error("admin: not configured");

  await createSessionRow(hashSessionToken(token), accountId);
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
    if (scope === "all") await deleteAccountSessions(session.accountId);
    else await deleteSession(session.tokenHash);
  }

  // Not delete(name): that omits Secure, and a browser ignores any Set-Cookie
  // for a `__Host-` name without it, so the cookie would survive logout.
  const { name, options } = sessionCookie(process.env.NODE_ENV);
  const { httpOnly, secure, sameSite, path } = options;
  (await cookies()).delete({ name, httpOnly, secure, sameSite, path });
}
