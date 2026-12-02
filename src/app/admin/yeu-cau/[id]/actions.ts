"use server";

import { revalidatePath } from "next/cache";
import type { UpdateFormState } from "@/lib/admin";
import { requireAdmin } from "@/server/admin/auth";
import { requestScope } from "@/server/admin/permissions";
import { readUpdateForm } from "@/server/admin/requests-schema";
import {
  updateRepairRequest,
  type UpdateOutcome,
} from "@/server/admin/requests-write-repo";

export async function updateRequestAction(
  _prev: UpdateFormState,
  fd: FormData,
): Promise<UpdateFormState> {
  const session = await requireAdmin();
  const form = readUpdateForm(fd);
  if (!form.ok) {
    const { fieldErrors, values } = form;
    return { status: "invalid", fieldErrors, values };
  }

  // Sent back when nothing was saved, so the admin's input is not lost.
  const values = {
    status: form.data.status,
    note: form.data.adminNote ?? "",
  };
  let outcome: UpdateOutcome;
  try {
    outcome = await updateRepairRequest(form.data, {
      scope: requestScope(session),
      actorId: session.accountId,
    });
  } catch {
    // Fixed text only: an error here could carry the note or request data.
    console.error("admin: update failed");
    return { status: "server_error", values };
  }

  // Also re-renders this page with the stored data, including the new version.
  revalidatePath("/admin", "layout");
  return outcome === "conflict"
    ? { status: "conflict", values }
    : { status: outcome };
}
