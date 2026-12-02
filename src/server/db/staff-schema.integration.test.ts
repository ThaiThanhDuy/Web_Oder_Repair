import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "./schema";

const {
  adminSessions,
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
  staffAccounts,
} = schema;

// The database may hold real dev data: every case runs inside a transaction
// that is always rolled back and only asserts on rows it created itself.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

afterAll(async () => {
  await pool.end();
});

/** Runs `run` in a transaction and rolls it back; a failed assertion still propagates. */
async function inRollback(run: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await run(tx);
      tx.rollback();
    });
  } catch (error) {
    // tx.rollback() throws drizzle's "Rollback" error: the expected way out.
    if (error instanceof Error && error.message === "Rollback") return;
    throw error;
  }
}

async function newAccount(tx: Tx, username: string) {
  const [row] = await tx
    .insert(staffAccounts)
    .values({
      username,
      displayName: "Integration Test",
      role: "technician",
      passwordHash: "x",
    })
    .returning();
  if (!row) throw new Error("account insert returned no row");
  return row;
}

async function newRequest(tx: Tx, assignedTo?: string) {
  const [row] = await tx
    .insert(repairRequests)
    .values({
      customerName: "Integration Test",
      phone: "+84900000000",
      address: "Test address",
      serviceCategory: "plumbing",
      urgency: "scheduled",
      consentAt: new Date(),
      assignedTo,
    })
    .returning();
  if (!row) throw new Error("request insert returned no row");
  return row;
}

/** Runs a statement in a savepoint so a constraint error does not abort the outer transaction. */
async function rejected(tx: Tx, run: (tx: Tx) => Promise<unknown>) {
  let caught: unknown;
  try {
    await tx.transaction(async (inner) => {
      await run(inner as unknown as Tx);
    });
  } catch (error) {
    caught = error;
  }
  return caught;
}

function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current && typeof current === "object") {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

describe("staff accounts schema", () => {
  it("applies column defaults", async () => {
    await inRollback(async (tx) => {
      const account = await newAccount(tx, "it.defaults");
      expect(account.mustChangePassword).toBe(true);
      expect(account.disabledAt).toBeNull();
      expect(account.createdAt).toBeInstanceOf(Date);
    });
  });

  it("rejects a username that breaks the check constraint", async () => {
    await inRollback(async (tx) => {
      for (const username of ["Bad Name", "ab", "UPPER.case"]) {
        const error = await rejected(tx, (t) => newAccount(t, username));
        expect(pgCode(error), username).toBe("23514");
      }
    });
  });

  it("rejects a duplicate username", async () => {
    await inRollback(async (tx) => {
      await newAccount(tx, "it.duplicate");
      const error = await rejected(tx, (t) => newAccount(t, "it.duplicate"));
      expect(pgCode(error)).toBe("23505");
    });
  });

  it("rejects an unknown role", async () => {
    await inRollback(async (tx) => {
      const error = await rejected(tx, (t) =>
        t.execute(
          sql`insert into staff_accounts (username, display_name, role, password_hash)
              values ('it.badrole', 'x', 'owner', 'x')`,
        ),
      );
      expect(pgCode(error)).toBe("22P02");
    });
  });
});

describe("staff account references", () => {
  it("blocks deleting an account that has a request assigned", async () => {
    await inRollback(async (tx) => {
      const account = await newAccount(tx, "it.assignee");
      await newRequest(tx, account.id);
      const error = await rejected(tx, (t) =>
        t.delete(staffAccounts).where(eq(staffAccounts.id, account.id)),
      );
      expect(pgCode(error)).toBe("23001");
    });
  });

  it("blocks deleting an account named in status or assignment history", async () => {
    await inRollback(async (tx) => {
      const actor = await newAccount(tx, "it.actor");
      const target = await newAccount(tx, "it.target");
      const request = await newRequest(tx);
      await tx.insert(requestStatusEvents).values({
        requestId: request.id,
        toStatus: "contacted",
        actorId: actor.id,
      });
      await tx.insert(requestAssignmentEvents).values({
        requestId: request.id,
        toAccountId: target.id,
      });

      const statusError = await rejected(tx, (t) =>
        t.delete(staffAccounts).where(eq(staffAccounts.id, actor.id)),
      );
      expect(pgCode(statusError)).toBe("23001");
      const assignmentError = await rejected(tx, (t) =>
        t.delete(staffAccounts).where(eq(staffAccounts.id, target.id)),
      );
      expect(pgCode(assignmentError)).toBe("23001");
    });
  });

  it("cascades both event tables when the request is deleted", async () => {
    await inRollback(async (tx) => {
      const account = await newAccount(tx, "it.cascade");
      const request = await newRequest(tx, account.id);
      await tx.insert(requestStatusEvents).values({
        requestId: request.id,
        toStatus: "new",
        actorId: account.id,
      });
      await tx.insert(requestAssignmentEvents).values({
        requestId: request.id,
        toAccountId: account.id,
        actorId: account.id,
      });

      await tx.delete(repairRequests).where(eq(repairRequests.id, request.id));

      const status = await tx
        .select()
        .from(requestStatusEvents)
        .where(eq(requestStatusEvents.requestId, request.id));
      const assignment = await tx
        .select()
        .from(requestAssignmentEvents)
        .where(eq(requestAssignmentEvents.requestId, request.id));
      expect(status).toHaveLength(0);
      expect(assignment).toHaveLength(0);

      // With the references gone the account can be deleted again.
      await tx.delete(staffAccounts).where(eq(staffAccounts.id, account.id));
    });
  });

  it("cascades an account's sessions when the account is deleted", async () => {
    await inRollback(async (tx) => {
      const account = await newAccount(tx, "it.sessions");
      const tokenHash = "f".repeat(64);
      await tx.insert(adminSessions).values({
        tokenHash,
        credentialTag: "legacy",
        accountId: account.id,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await tx.delete(staffAccounts).where(eq(staffAccounts.id, account.id));

      const left = await tx
        .select()
        .from(adminSessions)
        .where(eq(adminSessions.tokenHash, tokenHash));
      expect(left).toHaveLength(0);
    });
  });

  it("still accepts a legacy session without an account", async () => {
    await inRollback(async (tx) => {
      const tokenHash = "e".repeat(64);
      await tx.insert(adminSessions).values({
        tokenHash,
        credentialTag: "legacy",
        expiresAt: new Date(Date.now() + 60_000),
      });
      const [row] = await tx
        .select()
        .from(adminSessions)
        .where(eq(adminSessions.tokenHash, tokenHash));
      expect(row?.accountId).toBeNull();
    });
  });
});
