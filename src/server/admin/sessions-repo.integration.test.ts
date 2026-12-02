import { randomBytes } from "node:crypto";
import { eq, sql, TransactionRollbackError, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { createStaffAccount } from "./accounts-repo";
import { hashSessionToken, newSessionToken } from "./session";
import {
  createSessionRow,
  deleteAccountSessions,
  deleteSession,
  findValidSession,
} from "./sessions-repo";

// The database may hold real sessions, and createSessionRow deletes rows it did
// not create. So every case runs on this
// client inside a transaction that is always rolled back, and the repository
// only ever receives `tx` (its own transactions become savepoints).
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const db = drizzle(client, { schema });

/** A fresh account in the transaction; returns its id. */
async function newAccount(tx: DbTx, disabled = false): Promise<string> {
  const created = await createStaffAccount(
    {
      username: `t-${randomBytes(4).toString("hex")}`,
      displayName: "Test",
      role: "technician",
      passwordHash: "not-a-real-hash",
    },
    tx,
  );
  if (!created.ok) throw new Error("test: account not created");
  if (disabled) {
    await tx
      .update(staffAccounts)
      .set({ disabledAt: sql`now()` })
      .where(eq(staffAccounts.id, created.id));
  }
  return created.id;
}

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function withRollback(run: (tx: DbTx) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await run(tx);
      tx.rollback();
    }),
  ).rejects.toThrow(TransactionRollbackError);
}

const newHash = () => hashSessionToken(newSessionToken());

// now() is fixed for the whole transaction, so these offsets are exact.
const ago = (interval: string): SQL => sql`now() - ${interval}::interval`;
const ahead = (interval: string): SQL => sql`now() + ${interval}::interval`;

/** Inserts a row directly, so a case can give it old timestamps. */
async function seed(
  tx: DbTx,
  times: { lastSeenAt?: SQL; expiresAt?: SQL } = {},
  accountId: string,
): Promise<string> {
  const tokenHash = newHash();
  await tx.insert(adminSessions).values({
    tokenHash,
    accountId,
    lastSeenAt: times.lastSeenAt ?? sql`now()`,
    expiresAt: times.expiresAt ?? ahead("1 day"),
  });
  return tokenHash;
}

// Time comparisons stay in SQL to keep the microseconds that a JS Date drops.
async function read(tx: DbTx, tokenHash: string) {
  const [row] = await tx
    .select({
      accountId: adminSessions.accountId,
      seenNow: sql<boolean>`${adminSessions.lastSeenAt} = now()`,
      createdNow: sql<boolean>`${adminSessions.createdAt} = now()`,
      expiresIn30Days: sql<boolean>`${adminSessions.expiresAt} = now() + interval '30 days'`,
    })
    .from(adminSessions)
    .where(eq(adminSessions.tokenHash, tokenHash));
  return row;
}

describe("createSessionRow", () => {
  it("stores a session that is then found with its account", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const tokenHash = newHash();

      await createSessionRow(tokenHash, accountId, tx);

      expect(await read(tx, tokenHash)).toEqual({
        accountId,
        seenNow: true,
        createdNow: true,
        expiresIn30Days: true,
      });
      expect(await findValidSession(tokenHash, tx)).toMatchObject({
        accountId,
        role: "technician",
        displayName: "Test",
        mustChangePassword: true,
      });
    });
  });

  it("deletes expired and idle rows of any account and keeps live ones", async () => {
    await withRollback(async (tx) => {
      const mine = await newAccount(tx);
      const other = await newAccount(tx);
      const live = await seed(tx, { lastSeenAt: ago("6 days 23 hours") }, mine);
      const expired = await seed(tx, { expiresAt: ago("1 second") }, other);
      const expiringNow = await seed(tx, { expiresAt: sql`now()` }, mine);
      const idle = await seed(tx, { lastSeenAt: ago("7 days") }, other);
      const otherLive = await seed(tx, {}, other);
      const created = newHash();

      await createSessionRow(created, mine, tx);

      for (const kept of [live, otherLive, created]) {
        expect(await read(tx, kept)).toBeDefined();
      }
      for (const dead of [expired, expiringNow, idle]) {
        expect(await read(tx, dead)).toBeUndefined();
      }
    });
  });

  it("throws only the error code, without query parameters", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const tokenHash = await seed(tx, {}, accountId);

      // Duplicate primary key; only the repository's savepoint is aborted.
      const error: unknown = await createSessionRow(
        tokenHash,
        accountId,
        tx,
      ).then(
        () => expect.fail("insert should have failed"),
        (reason: unknown) => reason,
      );

      expect(error).toMatchObject({
        message: "admin: createSessionRow failed",
        code: "23505",
      });
      expect(error).not.toHaveProperty("cause");
      const exposed = `${(error as Error).stack} ${JSON.stringify(error)}`;
      expect(exposed).not.toContain(tokenHash);
      expect(exposed).not.toContain(accountId);
    });
  });
});

describe("findValidSession", () => {
  it("is null for an unknown token hash", async () => {
    await withRollback(async (tx) => {
      await seed(tx, {}, await newAccount(tx));

      expect(await findValidSession(newHash(), tx)).toBeNull();
    });
  });

  it.each([
    ["expired", () => ({ expiresAt: ago("1 second") })],
    ["expiring right now", () => ({ expiresAt: sql`now()` })],
    ["idle for 7 days", () => ({ lastSeenAt: ago("7 days") })],
  ])("is null and does not touch a session %s", async (_name, times) => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(
        tx,
        { lastSeenAt: ago("2 hours"), ...times() },
        await newAccount(tx),
      );

      expect(await findValidSession(tokenHash, tx)).toBeNull();
      expect((await read(tx, tokenHash))?.seenNow).toBe(false);
    });
  });

  it("is null and does not touch a session of a disabled account", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(
        tx,
        { lastSeenAt: ago("2 hours") },
        await newAccount(tx, true),
      );

      expect(await findValidSession(tokenHash, tx)).toBeNull();
      expect((await read(tx, tokenHash))?.seenNow).toBe(false);
    });
  });

  it("reads the role and flags of the account on every call", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const tokenHash = await seed(tx, {}, accountId);
      expect(await findValidSession(tokenHash, tx)).toMatchObject({
        role: "technician",
        mustChangePassword: true,
      });

      await tx
        .update(staffAccounts)
        .set({ role: "collaborator", mustChangePassword: false })
        .where(eq(staffAccounts.id, accountId));

      expect(await findValidSession(tokenHash, tx)).toMatchObject({
        role: "collaborator",
        mustChangePassword: false,
      });
    });
  });

  it("is valid just inside the idle window", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(
        tx,
        { lastSeenAt: ago("6 days 23 hours 59 minutes") },
        await newAccount(tx),
      );

      expect(await findValidSession(tokenHash, tx)).not.toBeNull();
    });
  });

  it("refreshes last_seen_at older than 60 minutes, only on that row", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const used = await seed(tx, { lastSeenAt: ago("61 minutes") }, accountId);
      const unused = await seed(
        tx,
        { lastSeenAt: ago("61 minutes") },
        accountId,
      );

      expect(await findValidSession(used, tx)).not.toBeNull();

      expect((await read(tx, used))?.seenNow).toBe(true);
      expect((await read(tx, unused))?.seenNow).toBe(false);
    });
  });

  it("leaves a newer last_seen_at alone", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(
        tx,
        { lastSeenAt: ago("59 minutes") },
        await newAccount(tx),
      );

      expect(await findValidSession(tokenHash, tx)).not.toBeNull();

      const [row] = await tx
        .select({
          unchanged: sql<boolean>`${adminSessions.lastSeenAt} = ${ago("59 minutes")}`,
        })
        .from(adminSessions)
        .where(eq(adminSessions.tokenHash, tokenHash));
      expect(row?.unchanged).toBe(true);
    });
  });
});

describe("deleteSession", () => {
  it("removes only the given session", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const removed = await seed(tx, {}, accountId);
      const kept = await seed(tx, {}, accountId);

      await deleteSession(removed, tx);

      expect(await findValidSession(removed, tx)).toBeNull();
      expect(await findValidSession(kept, tx)).not.toBeNull();
    });
  });
});

describe("deleteAccountSessions", () => {
  it("removes every session of that account and no other", async () => {
    await withRollback(async (tx) => {
      const target = await newAccount(tx);
      const other = await newAccount(tx);
      const first = await seed(tx, {}, target);
      const second = await seed(tx, {}, target);
      const foreign = await seed(tx, {}, other);

      await deleteAccountSessions(target, tx);

      expect(await read(tx, first)).toBeUndefined();
      expect(await read(tx, second)).toBeUndefined();
      expect(await read(tx, foreign)).toBeDefined();
    });
  });
});
