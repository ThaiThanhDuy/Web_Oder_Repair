"use server";

import { revalidatePath } from "next/cache";
import type { CreateAccountState } from "@/lib/staff";
import { createStaffAccount } from "@/server/admin/accounts-repo";
import { readCreateAccountForm } from "@/server/admin/accounts-schema";
import { requireAdmin } from "@/server/admin/auth";
import { hashAdminPassword } from "@/server/admin/password";
import { can } from "@/server/admin/permissions";
import { generateTempPassword } from "@/server/admin/temp-password";

const EMPTY_VALUES = { username: "", displayName: "", role: "" };
const TAKEN_ERROR = "Tên đăng nhập này đã có người dùng.";

export async function createAccountAction(
  _prev: CreateAccountState,
  fd: FormData,
): Promise<CreateAccountState> {
  const session = await requireAdmin();
  // Denied before the form is read: nothing is echoed back, no repo call.
  if (!can(session.role, "accounts:manage")) {
    return { status: "not_found", values: EMPTY_VALUES };
  }
  const form = readCreateAccountForm(fd);
  if (!form.ok) {
    const { fieldErrors, values } = form;
    return { status: "invalid", fieldErrors, values };
  }

  const { username, displayName, role } = form.data;
  // Sent back when nothing was saved, so the admin's input is not lost.
  const values = { username, displayName, role };
  try {
    // The plain password exists only in this call and in the returned state.
    const tempPassword = generateTempPassword();
    const passwordHash = await hashAdminPassword(tempPassword);
    const result = await createStaffAccount({
      username,
      displayName,
      role,
      passwordHash,
    });
    revalidatePath("/admin", "layout");
    if (!result.ok) {
      return {
        status: "invalid",
        fieldErrors: { username: TAKEN_ERROR },
        values,
      };
    }
    return { status: "created", username, tempPassword };
  } catch {
    // Fixed text only: an error here could carry the password or its hash.
    console.error("admin: create account failed");
    revalidatePath("/admin", "layout");
    return { status: "server_error", values };
  }
}
