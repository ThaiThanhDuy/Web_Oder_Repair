import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The database may hold real dev data: every case runs on its own client inside
// a transaction that is always rolled back, and only touches the row it inserts.
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

const SEEDED_AT = new Date("2000-01-01T00:00:00Z");

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function withRollback(run: (id: string) => Promise<void>): Promise<void> {
  await client.query("begin");
  try {
    // INSERT may set updated_at: the trigger only fires on UPDATE.
    const { rows } = await client.query<{ id: string }>(
      `insert into repair_requests
         (customer_name, phone, address, service_category, urgency,
          consent_at, updated_at)
       values ('Integration Test', '+84900000000', 'Test address',
               'plumbing', 'scheduled', now(), $1)
       returning id`,
      [SEEDED_AT],
    );
    const [seeded] = rows;
    if (!seeded) throw new Error("seed insert returned no row");
    await run(seeded.id);
  } finally {
    await client.query("rollback");
  }
}

// `isNow` is compared in SQL to keep the microseconds that a JS Date drops.
// now() is fixed for the whole transaction.
async function updateAndRead(id: string, assignment: string) {
  const { rows } = await client.query<{ updatedAt: Date; isNow: boolean }>(
    `update repair_requests set ${assignment} where id = $1
     returning updated_at as "updatedAt", updated_at = now() as "isNow"`,
    [id],
  );
  const [row] = rows;
  if (!row) throw new Error("update matched no row");
  return row;
}

describe("repair_requests.updated_at", () => {
  it("is set to the transaction time by a real change", async () => {
    await withRollback(async (id) => {
      const row = await updateAndRead(id, "status = 'contacted'");

      expect(row.isNow).toBe(true);
    });
  });

  it("is kept by a no-op update", async () => {
    await withRollback(async (id) => {
      const row = await updateAndRead(id, "status = status");

      expect(row.updatedAt).toEqual(SEEDED_AT);
    });
  });

  it("cannot be backdated by an update", async () => {
    await withRollback(async (id) => {
      const row = await updateAndRead(
        id,
        "updated_at = '1990-01-01T00:00:00Z'",
      );

      expect(row.isNow).toBe(true);
    });
  });

  it("is indexed for the retention purge", async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      `select indexdef from pg_indexes
       where tablename = 'repair_requests'
         and indexname = 'repair_requests_updated_at_idx'`,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toContain("(updated_at)");
  });
});
