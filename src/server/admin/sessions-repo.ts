import "server-only";
import { and, eq, gt, lte, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { adminSessions } from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import {
  SESSION_ABSOLUTE_DAYS,
  SESSION_IDLE_DAYS,
  SESSION_TOUCH_MINUTES,
} from "./session";

// All times come from the DB clock, so app and DB clock drift cannot matter.
const idleCutoff = sql`now() - make_interval(days => ${SESSION_IDLE_DAYS})`;
const touchCutoff = sql`now() - make_interval(mins => ${SESSION_TOUCH_MINUTES})`;
const absoluteExpiry = sql`now() + make_interval(days => ${SESSION_ABSOLUTE_DAYS})`;

/** Rethrows with only the pg/socket code: Drizzle's message lists the query
 *  parameters, and Next logs uncaught errors. No `cause` on purpose. */
async function guard<T>(op: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const outer = error as {
      code?: unknown;
      cause?: { code?: unknown };
    } | null;
    const code = outer?.cause?.code ?? outer?.code;
    throw Object.assign(new Error(`admin: ${op} failed`), {
      code: typeof code === "string" ? code : undefined,
    });
  }
}

/** Stores a new session and, in the same transaction, drops every dead row. */
export async function createSessionRow(
  tokenHash: string,
  credentialTag: string,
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
            ne(adminSessions.credentialTag, credentialTag),
          ),
        );
      await tx
        .insert(adminSessions)
        .values({ tokenHash, credentialTag, expiresAt: absoluteExpiry });
    }),
  );
}

/** True for a live session of the current credentials; extends its idle window. */
export async function findValidSession(
  tokenHash: string,
  credentialTag: string,
  db: DbExecutor = getDb(),
): Promise<boolean> {
  return guard("findValidSession", async () => {
    const [row] = await db
      .select({
        needsTouch: sql<boolean>`${adminSessions.lastSeenAt} <= ${touchCutoff}`,
      })
      .from(adminSessions)
      .where(
        and(
          eq(adminSessions.tokenHash, tokenHash),
          eq(adminSessions.credentialTag, credentialTag),
          gt(adminSessions.expiresAt, sql`now()`),
          gt(adminSessions.lastSeenAt, idleCutoff),
        ),
      );
    if (!row) return false;

    // At most one write per touch window, not one per request.
    if (row.needsTouch) {
      await db
        .update(adminSessions)
        .set({ lastSeenAt: sql`now()` })
        .where(eq(adminSessions.tokenHash, tokenHash));
    }
    return true;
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

export async function deleteAllSessions(
  db: DbExecutor = getDb(),
): Promise<void> {
  await guard("deleteAllSessions", async () => {
    await db.delete(adminSessions);
  });
}
