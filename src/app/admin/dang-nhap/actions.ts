"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_LIMITS, type LoginFormState } from "@/lib/admin";
import { startAdminSession } from "@/server/admin/auth";
import { findLoginAccount } from "@/server/admin/accounts-repo";
import { adminAvailable } from "@/server/admin/config";
import {
  deviceCookie,
  signDeviceToken,
  verifyDeviceToken,
} from "@/server/admin/device-cookie";
import { newSessionToken } from "@/server/admin/session";
import {
  loginGate,
  loginLimiters,
  processLogin,
  verifyStoredPassword,
  type LoginResult,
} from "@/server/admin/staff-login";
import { getClientIp } from "@/server/client-ip";
import { getServerEnv } from "@/server/env";

export async function loginAction(
  _prev: LoginFormState,
  fd: FormData,
): Promise<LoginFormState> {
  let result: LoginResult;
  try {
    const env = getServerEnv();
    const now = Date.now();
    const jar = await cookies();
    const device = deviceCookie(process.env.NODE_ENV);
    const clientIp = getClientIp(await headers(), env.TRUSTED_PROXY_HOPS);
    result = await processLogin(
      fd,
      { nowMs: now, clientIp },
      {
        available: adminAvailable(),
        findAccount: (name) => findLoginAccount(name),
        verify: verifyStoredPassword,
        newToken: newSessionToken,
        isTrustedDevice: (name) =>
          verifyDeviceToken(
            jar.get(device.name)?.value,
            name,
            now,
            env.FORM_TOKEN_SECRET,
          ),
        limiters: loginLimiters,
        gate: loginGate,
      },
    );
    if (result.ok) {
      await startAdminSession(result.accountId, result.token);
      // Remembers this browser for this username; it authenticates nothing.
      jar.set(
        device.name,
        signDeviceToken(result.username, now, env.FORM_TOKEN_SECRET),
        device.options,
      );
    }
  } catch {
    // Fixed text only: an error here could carry credentials or request data.
    console.error("admin: login failed (server error)");
    const username = fd.get("username");
    return {
      status: "server_error",
      username:
        typeof username === "string"
          ? username.trim().slice(0, ADMIN_LIMITS.usernameMax)
          : "",
    };
  }

  // Outside the try: redirect() works by throwing. The target is fixed.
  if (result.ok) redirect("/admin");
  return result.state;
}
