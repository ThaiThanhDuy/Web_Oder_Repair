import { randomBytes } from "node:crypto";
import { eq, sql, TransactionRollbackError, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { adminSessions } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { hashSessionToken, newSessionToken } from "./session";
import {
  createSessionRow,
  deleteAllSessions,
  deleteSession,
  findValidSession,
} from "./sessions-repo";

// The database may hold real sessions, and createSessionRow and
// deleteAllSessions delete rows they did not create. So every case runs on this
// client inside a transaction that is always rolled back, and the repository
// only ever receives `tx` (its own transactions become savepoints).
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const db = drizzle(client, { schema });

const TAG = `test-${randomBytes(8).toString("hex")}`;
const OTHER_TAG = `test-${randomBytes(8).toString("hex")}`;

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
  credentialTag = TAG,
): Promise<string> {
  const tokenHash = newHash();
  await tx.insert(adminSessions).values({
    tokenHash,
    credentialTag,
    lastSeenAt: times.lastSeenAt ?? sql`now()`,
    expiresAt: times.expiresAt ?? ahead("1 day"),
  });
  return tokenHash;
}

// Time comparisons stay in SQL to keep the microseconds that a JS Date drops.
async function read(tx: DbTx, tokenHash: string) {
  const [row] = await tx
    .select({
      credentialTag: adminSessions.credentialTag,
      seenNow: sql<boolean>`${adminSessions.lastSeenAt} = now()`,
      createdNow: sql<boolean>`${adminSessions.createdAt} = now()`,
      expiresIn30Days: sql<boolean>`${adminSessions.expiresAt} = now() + interval '30 days'`,
    })
    .from(adminSessions)
    .where(eq(adminSessions.tokenHash, tokenHash));
  return row;
}

describe("createSessionRow", () => {
  it("stores a session that is then found", async () => {
    await withRollback(async (tx) => {
      const tokenHash = newHash();

      await createSessionRow(tokenHash, TAG, tx);

      expect(await read(tx, tokenHash)).toEqual({
        credentialTag: TAG,
        seenNow: true,
        createdNow: true,
        expiresIn30Days: true,
      });
      expect(await findValidSession(tokenHash, TAG, tx)).toBe(true);
    });
  });

  it("deletes expired, idle and other-tag rows and keeps live ones", async () => {
    await withRollback(async (tx) => {
      const live = await seed(tx, { lastSeenAt: ago("6 days 23 hours") });
      const expired = await seed(tx, { expiresAt: ago("1 second") });
      const expiringNow = await seed(tx, { expiresAt: sql`now()` });
      const idle = await seed(tx, { lastSeenAt: ago("7 days") });
      const otherTag = await seed(tx, {}, OTHER_TAG);
      const created = newHash();

      await createSessionRow(created, TAG, tx);

      expect(await read(tx, live)).toBeDefined();
      expect(await read(tx, created)).toBeDefined();
      for (const dead of [expired, expiringNow, idle, otherTag]) {
        expect(await read(tx, dead)).toBeUndefined();
      }
    });
  });

  it("throws only the error code, without query parameters", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(tx);

      // Duplicate primary key; only the repository's savepoint is aborted.
      const error: unknown = await createSessionRow(tokenHash, TAG, tx).then(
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
      expect(exposed).not.toContain(TAG);
    });
  });
});

describe("findValidSession", () => {
  it("is false for an unknown token hash", async () => {
    await withRollback(async (tx) => {
      await seed(tx);

      expect(await findValidSession(newHash(), TAG, tx)).toBe(false);
    });
  });

  it.each([
    ["expired", () => ({ expiresAt: ago("1 second") })],
    ["expiring right now", () => ({ expiresAt: sql`now()` })],
    ["idle for 7 days", () => ({ lastSeenAt: ago("7 days") })],
  ])("is false and does not touch a session %s", async (_name, times) => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(tx, {
        lastSeenAt: ago("2 hours"),
        ...times(),
      });

      expect(await findValidSession(tokenHash, TAG, tx)).toBe(false);
      expect((await read(tx, tokenHash))?.seenNow).toBe(false);
    });
  });

  it("is false and does not touch a session of another tag", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(tx, { lastSeenAt: ago("2 hours") });

      expect(await findValidSession(tokenHash, OTHER_TAG, tx)).toBe(false);
      expect((await read(tx, tokenHash))?.seenNow).toBe(false);
    });
  });

  it("is true just inside the idle window", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(tx, {
        lastSeenAt: ago("6 days 23 hours 59 minutes"),
      });

      expect(await findValidSession(tokenHash, TAG, tx)).toBe(true);
    });
  });

  it("refreshes last_seen_at older than 60 minutes, only on that row", async () => {
    await withRollback(async (tx) => {
      const used = await seed(tx, { lastSeenAt: ago("61 minutes") });
      const unused = await seed(tx, { lastSeenAt: ago("61 minutes") });

      expect(await findValidSession(used, TAG, tx)).toBe(true);

      expect((await read(tx, used))?.seenNow).toBe(true);
      expect((await read(tx, unused))?.seenNow).toBe(false);
    });
  });

  it("leaves a newer last_seen_at alone", async () => {
    await withRollback(async (tx) => {
      const tokenHash = await seed(tx, { lastSeenAt: ago("59 minutes") });

      expect(await findValidSession(tokenHash, TAG, tx)).toBe(true);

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
      const removed = await seed(tx);
      const kept = await seed(tx);

      await deleteSession(removed, tx);

      expect(await findValidSession(removed, TAG, tx)).toBe(false);
      expect(await findValidSession(kept, TAG, tx)).toBe(true);
    });
  });
});

describe("deleteAllSessions", () => {
  it("removes sessions of every tag", async () => {
    await withRollback(async (tx) => {
      const first = await seed(tx);
      const second = await seed(tx, {}, OTHER_TAG);

      await deleteAllSessions(tx);

      expect(await read(tx, first)).toBeUndefined();
      expect(await read(tx, second)).toBeUndefined();
    });
  });
});
