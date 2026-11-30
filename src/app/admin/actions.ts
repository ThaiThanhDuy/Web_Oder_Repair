"use server";

import { redirect } from "next/navigation";
import { endAdminSession, requireAdmin } from "@/server/admin/auth";

async function logout(scope: "current" | "all"): Promise<never> {
  await requireAdmin();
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
