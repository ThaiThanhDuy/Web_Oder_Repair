"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ChangePasswordFormState } from "@/lib/admin";
import {
  changeOwnPassword,
  getActivePasswordHash,
} from "@/server/admin/accounts-repo";
import { readChangePasswordForm } from "@/server/admin/accounts-schema";
import { requireAdmin } from "@/server/admin/auth";
import { hashAdminPassword } from "@/server/admin/password";
import {
  hashSessionToken,
  newSessionToken,
  sessionCookie,
} from "@/server/admin/session";
import {
  loginGate,
  passwordChangeLimiter,
  verifyStoredPassword,
} from "@/server/admin/staff-login";

export async function changePasswordAction(
  _prev: ChangePasswordFormState,
  fd: FormData,
): Promise<ChangePasswordFormState> {
  // The only action that a must-change account may use besides logout.
  const session = await requireAdmin({ allowPasswordChange: true });
  const form = readChangePasswordForm(fd);
  if (!form.ok) return { status: "invalid", fieldErrors: form.fieldErrors };

  try {
    const now = Date.now();
    // Own counter per account, same limit as a login: a stolen session cannot
    // guess the current password more often than a stranger could, and failed
    // anonymous logins cannot lock the real user out of this form.
    const key = `pwchange:${session.accountId}`;
    if (!passwordChangeLimiter.isAllowed(key, now)) {
      console.warn("admin: password change rate limited");
      return { status: "rate_limited" };
    }
    if (!loginGate.tryAcquire()) return { status: "busy" };

    let passwordHash: string;
    try {
      const stored = await getActivePasswordHash(session.accountId);
      if (stored === null) return { status: "server_error" };
      if (!(await verifyStoredPassword(form.data.current, stored))) {
        passwordChangeLimiter.record(key, now);
        return { status: "wrong_current" };
      }
      passwordHash = await hashAdminPassword(form.data.next);
    } finally {
      loginGate.release();
    }

    const token = newSessionToken();
    const changed = await changeOwnPassword({
      accountId: session.accountId,
      passwordHash,
      newTokenHash: hashSessionToken(token),
    });
    revalidatePath("/admin", "layout");
    if (!changed) return { status: "server_error" };

    // The session row was inserted by the repository: only the cookie is left.
    const { name, options } = sessionCookie(process.env.NODE_ENV);
    (await cookies()).set(name, token, options);
  } catch {
    // Fixed text only: an error here could carry a password.
    console.error("admin: change password failed");
    return { status: "server_error" };
  }

  // Outside the try: redirect() works by throwing. The target is fixed.
  redirect("/admin");
}
