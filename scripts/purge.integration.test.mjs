import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GuardError, purgeExpired } from "./purge-core.mjs";

// The database may hold real dev data: every case runs on its own client inside
// a transaction that is ALWAYS rolled back, and only asserts on rows it inserted
// (counts are relative to a baseline). The CLI is only ever spawned with
// --dry-run. Keep it that way: this code hard-deletes rows.
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

const CUTOFF = "2000-06-01T00:00:00Z";

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

/** Inserts a request; `updatedAt` null keeps the column default now(). */
async function insertRequest(updatedAt) {
  const { rows } = await client.query(
    `insert into repair_requests
       (customer_name, phone, address, service_category, urgency,
        consent_at, updated_at)
     values ('Integration Test', '+84900000000', 'Test address',
             'plumbing', 'scheduled', now(), coalesce($1::timestamptz, now()))
     returning id`,
    [updatedAt],
  );
  return rows[0].id;
}

async function countExpired() {
  const { rows } = await client.query(
    `select
       (select count(*) from repair_requests
         where updated_at < $1)::int as requests,
       (select count(*) from request_status_events e
          join repair_requests r on r.id = e.request_id
         where r.updated_at < $1)::int as events`,
    [CUTOFF],
  );
  return rows[0];
}

/** Seeds A (expired, 2 events), B and C (newer than CUTOFF), then rolls back. */
async function withSeed(run) {
  await client.query("begin");
  try {
    const baseline = await countExpired();
    const a = await insertRequest("1999-12-31T00:00:00Z");
    await client.query(
      `insert into request_status_events (request_id, from_status, to_status)
       values ($1, null, 'new'), ($1, 'new', 'contacted')`,
      [a],
    );
    const b = await insertRequest("2000-12-31T00:00:00Z");
    const c = await insertRequest(null);
    await run({ a, b, c, baseline });
  } finally {
    await client.query("rollback");
  }
}

async function existing(ids) {
  const { rows } = await client.query(
    "select id from repair_requests where id = any($1::uuid[])",
    [ids],
  );
  return rows.map((row) => row.id).sort();
}

async function eventCount(requestId) {
  const { rows } = await client.query(
    `select count(*)::int as count from request_status_events
     where request_id = $1`,
    [requestId],
  );
  return rows[0].count;
}

describe("purgeExpired", () => {
  it("deletes expired requests with their events and keeps the rest", async () => {
    await withSeed(async ({ a, b, c, baseline }) => {
      const result = await purgeExpired(client, {
        cutoff: CUTOFF,
        dryRun: false,
      });

      expect(result).toEqual({
        requests: baseline.requests + 1,
        events: baseline.events + 2,
        cutoff: new Date(CUTOFF),
      });
      expect(await existing([a, b, c])).toEqual([b, c].sort());
      expect(await eventCount(a)).toBe(0);
    });
  });

  it("only counts on a dry run", async () => {
    await withSeed(async ({ a, b, c, baseline }) => {
      const result = await purgeExpired(client, {
        cutoff: CUTOFF,
        dryRun: true,
      });

      expect(result.requests).toBe(baseline.requests + 1);
      expect(result.events).toBe(baseline.events + 2);
      expect(await existing([a, b, c])).toEqual([a, b, c].sort());
      expect(await eventCount(a)).toBe(2);
    });
  });

  it("deletes nothing on a second run", async () => {
    await withSeed(async () => {
      await purgeExpired(client, { cutoff: CUTOFF, dryRun: false });

      const second = await purgeExpired(client, {
        cutoff: CUTOFF,
        dryRun: false,
      });

      expect(second.requests).toBe(0);
      expect(second.events).toBe(0);
    });
  });

  it("refuses a cutoff later than the retention floor", async () => {
    await withSeed(async ({ a, c }) => {
      await expect(
        purgeExpired(client, {
          cutoff: new Date().toISOString(),
          dryRun: false,
        }),
      ).rejects.toThrow(GuardError);

      expect(await existing([a, c])).toEqual([a, c].sort());
      expect(await eventCount(a)).toBe(2);
    });
  });

  it("defaults the cutoff to 24 months before the DB time", async () => {
    await withSeed(async () => {
      const result = await purgeExpired(client, { cutoff: null, dryRun: true });

      const { rows } = await client.query(
        "select now() - interval '24 months' as floor",
      );
      expect(result.cutoff).toEqual(rows[0].floor);
    });
  });
});

const CLI = fileURLToPath(new URL("./purge.mjs", import.meta.url));

/** Always adds --dry-run, so no case here can delete anything. */
function runDryCli(args = [], env = {}) {
  return spawnSync(process.execPath, [CLI, "--dry-run", ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
    timeout: 20_000,
  });
}

describe("purge.mjs", () => {
  it("prints one count line on a dry run", () => {
    const result = runDryCli();

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(
      /^purge: dry run requests=\d+ events=\d+ cutoff=\S+\n$/,
    );
  });

  it("exits 2 for a cutoff later than the retention floor", () => {
    const result = runDryCli(["--cutoff=2999-01-01T00:00:00Z"]);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "purge: refused, cutoff is later than the 24-month retention floor\n",
    );
  });

  it("exits 2 with the usage line for bad arguments", () => {
    const result = runDryCli(["--force"]);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "usage: purge.mjs [--dry-run] [--cutoff=<ISO>] | --repeat\n",
    );
  });

  it("exits 2 without DATABASE_URL", () => {
    const result = runDryCli([], { DATABASE_URL: "" });

    expect(result.status).toBe(2);
    expect(result.stderr).toBe("DATABASE_URL is not set\n");
  });

  it.each([
    // Nothing listens on port 1.
    ["postgres://app:s3cret-pass@127.0.0.1:1/app", "ECONNREFUSED"],
    ["postgres://app:s3cret-pass@[broken/app", "ERR_INVALID_URL"],
  ])("logs only a code when it cannot connect (%#)", (url, code) => {
    const result = runDryCli([], { DATABASE_URL: url });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(`purge: failed ${code}\n`);
  });
});
