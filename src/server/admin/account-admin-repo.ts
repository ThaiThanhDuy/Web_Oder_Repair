import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { OPEN_STATUSES } from "@/lib/admin";
import type { StaffRole } from "@/lib/staff";
import { getDb } from "@/server/db/client";
import {
  adminSessions,
  repairRequests,
  requestAssignmentEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbExecutor, DbTx } from "@/server/db/types";
import { guard } from "./guard";

// Account changes by an admin. Every function runs in one transaction that
// first locks the actor, the target and every active admin (ordered by id, so
// two admins cannot deadlock), then re-checks who may do what. Account rows
// are always locked before request rows.
export type AccountOutcome =
  "saved" | "unchanged" | "not_found" | "self" | "last_admin";

type Locked = {
  id: string;
  role: StaffRole;
  displayName: string;
  disabled: boolean;
};
type Context = { target: Locked; otherActiveAdmins: number };

/**
 * Locks and reads the rows involved. Null when the actor is not an active
 * admin in this transaction or the target does not exist.
 */
async function lockAccounts(
  tx: DbTx,
  actorId: string,
  targetId: string,
): Promise<Context | null> {
  const rows = await tx
    .select({
      id: staffAccounts.id,
      role: staffAccounts.role,
      displayName: staffAccounts.displayName,
      disabledAt: staffAccounts.disabledAt,
    })
    .from(staffAccounts)
    .where(
      or(
        inArray(staffAccounts.id, [actorId, targetId]),
        and(eq(staffAccounts.role, "admin"), isNull(staffAccounts.disabledAt)),
      ),
    )
    .orderBy(staffAccounts.id)
    .for("update");

  const accounts: Locked[] = rows.map((r) => ({
    id: r.id,
    role: r.role,
    displayName: r.displayName,
    disabled: r.disabledAt !== null,
  }));
  const actor = accounts.find((a) => a.id === actorId);
  if (!actor || actor.role !== "admin" || actor.disabled) return null;
  const target = accounts.find((a) => a.id === targetId);
  if (!target) return null;
  const otherActiveAdmins = accounts.filter(
    (a) => a.id !== targetId && a.role === "admin" && !a.disabled,
  ).length;
  return { target, otherActiveAdmins };
}

async function deleteSessions(tx: DbTx, accountId: string): Promise<void> {
  await tx.delete(adminSessions).where(eq(adminSessions.accountId, accountId));
}

/**
 * Open jobs of the account become "Chưa giao", one assignment event each.
 * Done and cancelled jobs keep the name for the record.
 */
async function unassignOpenJobs(
  tx: DbTx,
  accountId: string,
  actorId: string,
): Promise<void> {
  const open = await tx
    .select({ id: repairRequests.id })
    .from(repairRequests)
    .where(
      and(
        eq(repairRequests.assignedTo, accountId),
        inArray(repairRequests.status, [...OPEN_STATUSES]),
      ),
    )
    .for("update");
  if (open.length === 0) return;

  const ids = open.map((r) => r.id);
  await tx
    .update(repairRequests)
    .set({ assignedTo: null })
    .where(inArray(repairRequests.id, ids));
  await tx.insert(requestAssignmentEvents).values(
    ids.map((requestId) => ({
      requestId,
      fromAccountId: accountId,
      toAccountId: null,
      actorId,
    })),
  );
}

/**
 * Display name and role. Changing your own role is refused (`self`); your own
 * display name may change. A role change ends the target's sessions, and
 * leaving `technician` un-assigns their open jobs.
 */
export async function updateStaffAccount(
  input: { id: string; displayName: string; role: StaffRole },
  actorId: string,
  db: DbExecutor = getDb(),
): Promise<AccountOutcome> {
  return guard("updateStaffAccount", () =>
    db.transaction(async (tx): Promise<AccountOutcome> => {
      const locked = await lockAccounts(tx, actorId, input.id);
      if (!locked) return "not_found";
      const { target, otherActiveAdmins } = locked;
      const roleChanged = target.role !== input.role;

      if (roleChanged && target.id === actorId) return "self";
      if (
        roleChanged &&
        target.role === "admin" &&
        !target.disabled &&
        otherActiveAdmins === 0
      ) {
        return "last_admin";
      }

      if (!roleChanged && target.displayName === input.displayName) {
        return "unchanged";
      }

      await tx
        .update(staffAccounts)
        .set({ displayName: input.displayName, role: input.role })
        .where(eq(staffAccounts.id, target.id));
      if (roleChanged) {
        await deleteSessions(tx, target.id);
        if (target.role === "technician") {
          await unassignOpenJobs(tx, target.id, actorId);
        }
      }
      return "saved";
    }),
  );
}

/**
 * Disables or re-enables an account. Disabling ends its sessions and
 * un-assigns its open jobs; enabling restores neither. Never your own account.
 */
export async function setAccountDisabled(
  input: { id: string; disabled: boolean },
  actorId: string,
  db: DbExecutor = getDb(),
): Promise<AccountOutcome> {
  return guard("setAccountDisabled", () =>
    db.transaction(async (tx): Promise<AccountOutcome> => {
      const locked = await lockAccounts(tx, actorId, input.id);
      if (!locked) return "not_found";
      const { target, otherActiveAdmins } = locked;

      if (target.id === actorId) return "self";
      if (target.disabled === input.disabled) return "unchanged";
      if (
        input.disabled &&
        target.role === "admin" &&
        otherActiveAdmins === 0
      ) {
        return "last_admin";
      }

      await tx
        .update(staffAccounts)
        .set({ disabledAt: input.disabled ? sql`now()` : null })
        .where(eq(staffAccounts.id, target.id));
      if (input.disabled) {
        await deleteSessions(tx, target.id);
        await unassignOpenJobs(tx, target.id, actorId);
      }
      return "saved";
    }),
  );
}

/**
 * Stores a new (temporary) password hash: the target must change it at the
 * next login and every session of theirs ends. A disabled target stays
 * disabled. Never your own account (use "Đổi mật khẩu").
 */
export async function resetAccountPassword(
  input: { id: string; passwordHash: string },
  actorId: string,
  db: DbExecutor = getDb(),
): Promise<"saved" | "not_found" | "self"> {
  return guard("resetAccountPassword", () =>
    db.transaction(async (tx): Promise<"saved" | "not_found" | "self"> => {
      const locked = await lockAccounts(tx, actorId, input.id);
      if (!locked) return "not_found";
      if (locked.target.id === actorId) return "self";

      await tx
        .update(staffAccounts)
        .set({ passwordHash: input.passwordHash, mustChangePassword: true })
        .where(eq(staffAccounts.id, locked.target.id));
      await deleteSessions(tx, locked.target.id);
      return "saved";
    }),
  );
}
