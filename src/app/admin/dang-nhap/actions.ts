"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_LIMITS, type LoginFormState } from "@/lib/admin";
import { startAdminSession } from "@/server/admin/auth";
import { getAdminConfig } from "@/server/admin/config";
import {
  loginGate,
  loginLimiters,
  processLogin,
  type LoginResult,
} from "@/server/admin/login";
import { verifyAdminPassword } from "@/server/admin/password";
import { newSessionToken } from "@/server/admin/session";
import { getClientIp } from "@/server/client-ip";
import { getServerEnv } from "@/server/env";

export async function loginAction(
  _prev: LoginFormState,
  fd: FormData,
): Promise<LoginFormState> {
  let result: LoginResult;
  try {
    const clientIp = getClientIp(
      await headers(),
      getServerEnv().TRUSTED_PROXY_HOPS,
    );
    result = await processLogin(
      fd,
      { nowMs: Date.now(), clientIp },
      {
        config: getAdminConfig(),
        verify: verifyAdminPassword,
        newToken: newSessionToken,
        limiters: loginLimiters,
        gate: loginGate,
      },
    );
    if (result.ok) await startAdminSession(result.token);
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
