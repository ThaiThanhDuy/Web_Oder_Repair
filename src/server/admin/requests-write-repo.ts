import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { RequestStatus } from "@/lib/booking";
import { getDb } from "@/server/db/client";
import {
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import { guard } from "./guard";
import { canTechMove, type RequestScope } from "./permissions";
import { scopeWhere } from "./request-scope";
import { versionColumn } from "./request-version";

// Writes to requests. Every function takes the caller's scope and account: a
// scope that may not do the operation gets "not_found" without a query.
type WriteCtx = { scope: RequestScope; actorId: string };

export type UpdateOutcome = "saved" | "unchanged" | "conflict" | "not_found";
export type AssignOutcome = UpdateOutcome | "invalid_assignee";
export type ProgressOutcome =
  "saved" | "conflict" | "not_found" | "not_allowed";

/**
 * Saves status and note in one transaction, only if the row still has the
 * version the admin saw. Writes nothing when nothing differs, so `updated_at`
 * (the retention clock) does not move. A status change adds one history event.
 */
export async function updateRepairRequest(
  input: {
    id: string;
    status: RequestStatus;
    adminNote: string | null;
    version: string;
  },
  ctx: WriteCtx,
  db: DbExecutor = getDb(),
): Promise<UpdateOutcome> {
  if (ctx.scope.kind !== "all") return "not_found";
  return guard("updateRepairRequest", () =>
    db.transaction(async (tx): Promise<UpdateOutcome> => {
      // The row lock keeps the version check valid until commit.
      const [current] = await tx
        .select({
          status: repairRequests.status,
          adminNote: repairRequests.adminNote,
          version: versionColumn,
        })
        .from(repairRequests)
        .where(eq(repairRequests.id, input.id))
        .for("update");
      if (!current) return "not_found";
      if (current.version !== input.version) return "conflict";

      const statusChanged = current.status !== input.status;
      if (!statusChanged && current.adminNote === input.adminNote) {
        return "unchanged";
      }

      await tx
        .update(repairRequests)
        .set({ status: input.status, adminNote: input.adminNote })
        .where(eq(repairRequests.id, input.id));
      if (statusChanged) {
        await tx.insert(requestStatusEvents).values({
          requestId: input.id,
          fromStatus: current.status,
          toStatus: input.status,
          actorId: ctx.actorId,
        });
      }
      return "saved";
    }),
  );
}

/**
 * Hands a request to a technician (or takes it back with `assigneeId` null).
 * The assignee row is locked `for share` first, so a concurrent disable or
 * role change waits; then the request row `for update`. Moves `updated_at`.
 */
export async function assignRequest(
  input: { id: string; assigneeId: string | null; version: string },
  ctx: WriteCtx,
  db: DbExecutor = getDb(),
): Promise<AssignOutcome> {
  if (ctx.scope.kind !== "all") return "not_found";
  return guard("assignRequest", () =>
    db.transaction(async (tx): Promise<AssignOutcome> => {
      const [assignee] = input.assigneeId
        ? await tx
            .select({
              role: staffAccounts.role,
              disabledAt: staffAccounts.disabledAt,
            })
            .from(staffAccounts)
            .where(eq(staffAccounts.id, input.assigneeId))
            .for("share")
        : [];

      const [current] = await tx
        .select({
          assignedTo: repairRequests.assignedTo,
          version: versionColumn,
        })
        .from(repairRequests)
        .where(eq(repairRequests.id, input.id))
        .for("update");
      if (!current) return "not_found";
      if (current.version !== input.version) return "conflict";
      if (current.assignedTo === input.assigneeId) return "unchanged";
      if (
        input.assigneeId &&
        (!assignee || assignee.role !== "technician" || assignee.disabledAt)
      ) {
        return "invalid_assignee";
      }

      await tx
        .update(repairRequests)
        .set({ assignedTo: input.assigneeId })
        .where(eq(repairRequests.id, input.id));
      await tx.insert(requestAssignmentEvents).values({
        requestId: input.id,
        fromAccountId: current.assignedTo,
        toAccountId: input.assigneeId,
        actorId: ctx.actorId,
      });
      return "saved";
    }),
  );
}

/**
 * A technician moves their own job along `TECH_TRANSITIONS`. The row must be in
 * their scope; anything else answers like an unknown id and writes nothing.
 * The acting account is locked `for share` first (accounts before requests) and
 * must still be an active technician, so a request in flight while the account
 * is disabled or changed to another role cannot reopen a kept done job.
 */
export async function updateJobProgress(
  input: { id: string; toStatus: RequestStatus; version: string },
  ctx: WriteCtx,
  db: DbExecutor = getDb(),
): Promise<ProgressOutcome> {
  if (ctx.scope.kind !== "assigned") return "not_found";
  const { scope } = ctx;
  return guard("updateJobProgress", () =>
    db.transaction(async (tx): Promise<ProgressOutcome> => {
      const [actor] = await tx
        .select({ id: staffAccounts.id })
        .from(staffAccounts)
        .where(
          and(
            eq(staffAccounts.id, ctx.actorId),
            isNull(staffAccounts.disabledAt),
            eq(staffAccounts.role, "technician"),
          ),
        )
        .for("share");
      if (!actor) return "not_found";

      const [current] = await tx
        .select({ status: repairRequests.status, version: versionColumn })
        .from(repairRequests)
        .where(and(eq(repairRequests.id, input.id), scopeWhere(scope)))
        .for("update", { of: repairRequests });
      if (!current) return "not_found";
      if (current.version !== input.version) return "conflict";
      if (!canTechMove(current.status, input.toStatus)) return "not_allowed";

      await tx
        .update(repairRequests)
        .set({ status: input.toStatus })
        .where(eq(repairRequests.id, input.id));
      await tx.insert(requestStatusEvents).values({
        requestId: input.id,
        fromStatus: current.status,
        toStatus: input.toStatus,
        actorId: ctx.actorId,
      });
      return "saved";
    }),
  );
}
