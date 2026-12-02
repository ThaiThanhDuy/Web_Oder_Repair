import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { StaffRole } from "@/lib/staff";
import { getDb } from "@/server/db/client";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import { guard } from "./guard";
import { createSessionRow } from "./sessions-repo";

export interface StaffAccount {
  id: string;
  username: string;
  displayName: string;
  role: StaffRole;
  mustChangePassword: boolean;
  disabled: boolean;
  createdAt: Date;
}

const accountColumns = {
  id: staffAccounts.id,
  username: staffAccounts.username,
  displayName: staffAccounts.displayName,
  role: staffAccounts.role,
  mustChangePassword: staffAccounts.mustChangePassword,
  disabled: sql<boolean>`${staffAccounts.disabledAt} is not null`,
  createdAt: staffAccounts.createdAt,
};

/** Expects an already normalised username. */
export async function findLoginAccount(
  username: string,
  db: DbExecutor = getDb(),
): Promise<{ id: string; passwordHash: string; disabled: boolean } | null> {
  return guard("findLoginAccount", async () => {
    const [row] = await db
      .select({
        id: staffAccounts.id,
        passwordHash: staffAccounts.passwordHash,
        disabled: sql<boolean>`${staffAccounts.disabledAt} is not null`,
      })
      .from(staffAccounts)
      .where(eq(staffAccounts.username, username));
    return row ?? null;
  });
}

/** The stored hash of an active account; null when missing or disabled. */
export async function getActivePasswordHash(
  accountId: string,
  db: DbExecutor = getDb(),
): Promise<string | null> {
  return guard("getActivePasswordHash", async () => {
    const [row] = await db
      .select({ passwordHash: staffAccounts.passwordHash })
      .from(staffAccounts)
      .where(
        and(eq(staffAccounts.id, accountId), isNull(staffAccounts.disabledAt)),
      );
    return row?.passwordHash ?? null;
  });
}

/** Active first, then role in enum order, display name, id. */
export async function listStaffAccounts(
  db: DbExecutor = getDb(),
): Promise<StaffAccount[]> {
  return guard("listStaffAccounts", () =>
    db
      .select(accountColumns)
      .from(staffAccounts)
      .orderBy(
        sql`${staffAccounts.disabledAt} is not null`,
        asc(staffAccounts.role),
        asc(staffAccounts.displayName),
        asc(staffAccounts.id),
      ),
  );
}

export async function getStaffAccount(
  id: string,
  db: DbExecutor = getDb(),
): Promise<StaffAccount | null> {
  return guard("getStaffAccount", async () => {
    const [row] = await db
      .select(accountColumns)
      .from(staffAccounts)
      .where(eq(staffAccounts.id, id));
    return row ?? null;
  });
}

/** Active technicians only: the people a request can be assigned to. */
export async function listActiveTechnicians(
  db: DbExecutor = getDb(),
): Promise<{ id: string; displayName: string }[]> {
  return guard("listActiveTechnicians", () =>
    db
      .select({ id: staffAccounts.id, displayName: staffAccounts.displayName })
      .from(staffAccounts)
      .where(
        and(
          eq(staffAccounts.role, "technician"),
          isNull(staffAccounts.disabledAt),
        ),
      )
      .orderBy(asc(staffAccounts.displayName), asc(staffAccounts.id)),
  );
}

function isUniqueViolation(error: unknown): boolean {
  const outer = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return (outer?.cause?.code ?? outer?.code) === "23505";
}

/**
 * Creates an account that must change its password at first login. The insert
 * runs in its own (nested) transaction so a duplicate username rolls back only
 * itself and leaves a caller's transaction usable.
 */
export async function createStaffAccount(
  input: {
    username: string;
    displayName: string;
    role: StaffRole;
    passwordHash: string;
  },
  db: DbExecutor = getDb(),
): Promise<{ ok: true; id: string } | { ok: false; reason: "username_taken" }> {
  return guard("createStaffAccount", async () => {
    try {
      const id = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(staffAccounts)
          .values({ ...input, mustChangePassword: true })
          .returning({ id: staffAccounts.id });
        if (!row) throw new Error("insert returned no row");
        return row.id;
      });
      return { ok: true as const, id };
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { ok: false as const, reason: "username_taken" as const };
      }
      throw error;
    }
  });
}

/**
 * Own password change, in one transaction: the new hash is stored and the
 * must-change flag cleared (only for an active account), every session of the
 * account is deleted, and the new session row is inserted, so the old cookie
 * and every other device stop working. false when the account is missing or
 * disabled; nothing is changed then.
 */
export async function changeOwnPassword(
  input: { accountId: string; passwordHash: string; newTokenHash: string },
  db: DbExecutor = getDb(),
): Promise<boolean> {
  return guard("changeOwnPassword", () =>
    db.transaction(async (tx) => {
      const updated = await tx
        .update(staffAccounts)
        .set({ passwordHash: input.passwordHash, mustChangePassword: false })
        .where(
          and(
            eq(staffAccounts.id, input.accountId),
            isNull(staffAccounts.disabledAt),
          ),
        )
        .returning({ id: staffAccounts.id });
      if (updated.length === 0) return false;

      await tx
        .delete(adminSessions)
        .where(eq(adminSessions.accountId, input.accountId));
      await createSessionRow(input.newTokenHash, input.accountId, tx);
      return true;
    }),
  );
}
