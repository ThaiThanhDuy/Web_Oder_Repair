"use server";

import { revalidatePath } from "next/cache";
import type { AssignFormState, UpdateFormState } from "@/lib/admin";
import type { ProgressFormState } from "@/lib/staff";
import { requireAdmin } from "@/server/admin/auth";
import { can, requestScope } from "@/server/admin/permissions";
import {
  readAssignForm,
  readProgressForm,
  readUpdateForm,
} from "@/server/admin/requests-schema";
import {
  assignRequest,
  updateJobProgress,
  updateRepairRequest,
  type ProgressOutcome,
  type UpdateOutcome,
} from "@/server/admin/requests-write-repo";

export async function updateRequestAction(
  _prev: UpdateFormState,
  fd: FormData,
): Promise<UpdateFormState> {
  const session = await requireAdmin();
  // Denied before the form is read: nothing is echoed back, no repo call.
  if (!can(session.role, "requests:edit")) return { status: "not_found" };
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

export async function assignRequestAction(
  _prev: AssignFormState,
  fd: FormData,
): Promise<AssignFormState> {
  const session = await requireAdmin();
  if (!can(session.role, "requests:assign")) return { status: "not_found" };
  const form = readAssignForm(fd);
  if (!form.ok) return { status: "invalid", assignee: form.assignee };

  // Sent back when nothing was saved, so the choice is not lost.
  const assignee = form.data.assigneeId ?? "";
  let outcome: Awaited<ReturnType<typeof assignRequest>>;
  try {
    outcome = await assignRequest(form.data, {
      scope: requestScope(session),
      actorId: session.accountId,
    });
  } catch {
    // Fixed text only: an error here could carry request data.
    console.error("admin: assign failed");
    return { status: "server_error", assignee };
  }

  // Also re-renders this page with the stored data, including the new version.
  revalidatePath("/admin", "layout");
  switch (outcome) {
    case "conflict":
      return { status: "conflict", assignee };
    case "invalid_assignee":
      return { status: "invalid", assignee };
    default:
      return { status: outcome };
  }
}

export async function progressAction(
  _prev: ProgressFormState,
  fd: FormData,
): Promise<ProgressFormState> {
  const session = await requireAdmin();
  if (!can(session.role, "jobs:progress")) return { status: "not_found" };
  const form = readProgressForm(fd);
  // Only a forged or stale post gets here: no repo call, nothing is echoed.
  if (!form.ok) return { status: "not_allowed" };

  let outcome: ProgressOutcome;
  try {
    outcome = await updateJobProgress(form.data, {
      scope: requestScope(session),
      actorId: session.accountId,
    });
  } catch {
    // Fixed text only: an error here could carry request data.
    console.error("admin: progress failed");
    return { status: "server_error" };
  }

  // Also re-renders this page with the stored data, including the new version.
  revalidatePath("/admin", "layout");
  return { status: outcome };
}
