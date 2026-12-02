import { randomBytes, randomUUID } from "node:crypto";
import { eq, sql, TransactionRollbackError, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, expect } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import type { StaffRole } from "@/lib/staff";
import * as schema from "@/server/db/schema";
import { repairRequests, staffAccounts } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";

// The database may hold real requests. Every case runs on its own client inside
// a transaction that is always rolled back, and the repository only ever
// receives `tx` (its own transactions become savepoints).
export function createRollbackRunner() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(client, { schema });

  beforeAll(async () => {
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  return async function withRollback(
    run: (tx: DbTx) => Promise<void>,
  ): Promise<void> {
    await expect(
      db.transaction(
        async (tx) => {
          await run(tx);
          tx.rollback();
        },
        // One snapshot, so rows committed meanwhile cannot change the counts.
        { isolationLevel: "repeatable read" },
      ),
    ).rejects.toThrow(TransactionRollbackError);
  };
}

export const NAME = `test-${randomUUID()}`;

export const at = (timestamp: string): SQL => sql`${timestamp}::timestamptz`;

/** Year 2999 puts seeds ahead of every real row in the list. */
export const future = (second: number): Date =>
  new Date(Date.UTC(2999, 0, 1, 0, 0, second));

/** `updated_at` of a fresh seed, and the version text that matches it. */
export const SEEDED_UPDATED_AT = "2001-02-03 04:05:06.789012+00";
export const SEEDED_VERSION = "2001-02-03T04:05:06.789012Z";

export async function seedRequest(
  tx: DbTx,
  values: Partial<typeof repairRequests.$inferInsert> = {},
): Promise<string> {
  const [row] = await tx
    .insert(repairRequests)
    .values({
      customerName: NAME,
      phone: "+84900000000",
      address: "1 Đường Thử Nghiệm",
      serviceCategory: "electrical",
      urgency: "urgent",
      createdAt: future(0),
      // The trigger runs only on UPDATE, so this old value is kept.
      updatedAt: at(SEEDED_UPDATED_AT),
      consentAt: new Date("2001-02-03T04:05:06Z"),
      ...values,
    })
    .returning({ id: repairRequests.id });
  return row!.id;
}

/** One seed per status, `new` the oldest and `cancelled` the newest. */
export async function seedEachStatus(
  tx: DbTx,
  statuses: readonly RequestStatus[],
): Promise<Map<RequestStatus, string>> {
  const ids = new Map<RequestStatus, string>();
  for (const [index, status] of statuses.entries()) {
    ids.set(
      status,
      await seedRequest(tx, { status, createdAt: future(index) }),
    );
  }
  return ids;
}

/**
 * The stored row. `ctid` changes with every UPDATE, even one that changes no
 * value. Time comparisons stay in SQL to keep the microseconds.
 */
export async function readRequest(tx: DbTx, id: string) {
  const [row] = await tx
    .select({
      status: repairRequests.status,
      adminNote: repairRequests.adminNote,
      ctid: sql<string>`ctid::text`,
      updatedNow: sql<boolean>`${repairRequests.updatedAt} = now()`,
      updatedAsSeeded: sql<boolean>`${repairRequests.updatedAt} = ${at(SEEDED_UPDATED_AT)}`,
    })
    .from(repairRequests)
    .where(eq(repairRequests.id, id));
  return row!;
}

/** A staff account named t-<8 hex>; rolled back with the test transaction. */
export async function seedStaff(
  tx: DbTx,
  role: StaffRole,
  displayName: string,
  values: Partial<typeof staffAccounts.$inferInsert> = {},
): Promise<string> {
  const [row] = await tx
    .insert(staffAccounts)
    .values({
      username: `t-${randomBytes(4).toString("hex")}`,
      displayName,
      role,
      passwordHash: "hash",
      ...values,
    })
    .returning({ id: staffAccounts.id });
  return row!.id;
}
