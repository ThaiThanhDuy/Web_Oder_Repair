"use server";

import { redirect } from "next/navigation";
import { endAdminSession } from "@/server/admin/auth";

// No requireAdmin() here: it would redirect before the cookie of a dead session
// is cleared. endAdminSession() checks the session itself and deletes rows only
// for a live one, so keep every delete behind it.
async function logout(scope: "current" | "all"): Promise<never> {
  await endAdminSession(scope);
  redirect("/admin/dang-nhap");
}

export async function logoutAction(): Promise<void> {
  await logout("current");
}

/** Signs out every device, including this one. */
export async function logoutAllAction(): Promise<void> {
  await logout("all");
}
