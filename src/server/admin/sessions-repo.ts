import "server-only";
import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import type { StaffRole } from "@/lib/staff";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import { guard } from "./guard";
import {
  SESSION_ABSOLUTE_DAYS,
  SESSION_IDLE_DAYS,
  SESSION_TOUCH_MINUTES,
} from "./session";

// All times come from the DB clock, so app and DB clock drift cannot matter.
const idleCutoff = sql`now() - make_interval(days => ${SESSION_IDLE_DAYS})`;
const touchCutoff = sql`now() - make_interval(mins => ${SESSION_TOUCH_MINUTES})`;
const absoluteExpiry = sql`now() + make_interval(days => ${SESSION_ABSOLUTE_DAYS})`;

export interface SessionAccount {
  accountId: string;
  username: string;
  displayName: string;
  role: StaffRole;
  mustChangePassword: boolean;
}

/** Stores a new session and, in the same transaction, drops every dead row. */
export async function createSessionRow(
  tokenHash: string,
  accountId: string,
  db: DbExecutor = getDb(),
): Promise<void> {
  await guard("createSessionRow", () =>
    db.transaction(async (tx) => {
      await tx
        .delete(adminSessions)
        .where(
          or(
            lte(adminSessions.expiresAt, sql`now()`),
            lte(adminSessions.lastSeenAt, idleCutoff),
          ),
        );
      await tx
        .insert(adminSessions)
        .values({ tokenHash, accountId, expiresAt: absoluteExpiry });
    }),
  );
}

/**
 * The account of a live session, else null. A disabled account has no valid
 * session. Extends the idle window.
 */
export async function findValidSession(
  tokenHash: string,
  db: DbExecutor = getDb(),
): Promise<SessionAccount | null> {
  return guard("findValidSession", async () => {
    const [row] = await db
      .select({
        accountId: staffAccounts.id,
        username: staffAccounts.username,
        displayName: staffAccounts.displayName,
        role: staffAccounts.role,
        mustChangePassword: staffAccounts.mustChangePassword,
        needsTouch: sql<boolean>`${adminSessions.lastSeenAt} <= ${touchCutoff}`,
      })
      .from(adminSessions)
      .innerJoin(staffAccounts, eq(staffAccounts.id, adminSessions.accountId))
      .where(
        and(
          eq(adminSessions.tokenHash, tokenHash),
          isNull(staffAccounts.disabledAt),
          gt(adminSessions.expiresAt, sql`now()`),
          gt(adminSessions.lastSeenAt, idleCutoff),
        ),
      );
    if (!row) return null;

    // At most one write per touch window, not one per request.
    if (row.needsTouch) {
      await db
        .update(adminSessions)
        .set({ lastSeenAt: sql`now()` })
        .where(eq(adminSessions.tokenHash, tokenHash));
    }
    return {
      accountId: row.accountId,
      username: row.username,
      displayName: row.displayName,
      role: row.role,
      mustChangePassword: row.mustChangePassword,
    };
  });
}

export async function deleteSession(
  tokenHash: string,
  db: DbExecutor = getDb(),
): Promise<void> {
  await guard("deleteSession", async () => {
    await db
      .delete(adminSessions)
      .where(eq(adminSessions.tokenHash, tokenHash));
  });
}

/** Every session of one account (all its devices). */
export async function deleteAccountSessions(
  accountId: string,
  db: DbExecutor = getDb(),
): Promise<void> {
  await guard("deleteAccountSessions", async () => {
    await db
      .delete(adminSessions)
      .where(eq(adminSessions.accountId, accountId));
  });
}
