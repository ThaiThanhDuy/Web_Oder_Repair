import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ADMIN_PAGE_SIZE, OPEN_STATUSES } from "@/lib/admin";
import { REQUEST_STATUSES } from "@/lib/booking";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import {
  countRequestsByStatus,
  getRepairRequest,
  listRepairRequests,
  updateRepairRequest,
} from "./requests-repo";
import {
  at,
  future,
  NAME,
  SEEDED_VERSION,
  seedEachStatus,
  seedRequest,
  createRollbackRunner,
} from "./requests-repo.test-helpers";

const withRollback = createRollbackRunner();

const idsOf = (items: { id: string }[]) => items.map((item) => item.id);

describe("listRepairRequests", () => {
  it("lists open requests newest first, without done and cancelled", async () => {
    await withRollback(async (tx) => {
      const ids = await seedEachStatus(tx, REQUEST_STATUSES);

      const { items } = await listRepairRequests(
        { filter: "open", page: 1 },
        tx,
      );

      const newestFirst = [...OPEN_STATUSES].reverse().map((s) => ids.get(s));
      expect(idsOf(items).slice(0, newestFirst.length)).toEqual(newestFirst);
      expect(idsOf(items)).not.toContain(ids.get("done"));
      expect(idsOf(items)).not.toContain(ids.get("cancelled"));
      for (const item of items) {
        expect(OPEN_STATUSES).toContain(item.status);
      }
    });
  });

  it.each(REQUEST_STATUSES)("filters by the status %s", async (status) => {
    await withRollback(async (tx) => {
      const ids = await seedEachStatus(tx, REQUEST_STATUSES);

      const { items } = await listRepairRequests(
        { filter: status, page: 1 },
        tx,
      );

      expect(items[0]?.id).toBe(ids.get(status));
      expect(items.every((item) => item.status === status)).toBe(true);
    });
  });

  it("lists every status for the all filter", async () => {
    await withRollback(async (tx) => {
      const ids = await seedEachStatus(tx, REQUEST_STATUSES);

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        tx,
      );

      expect(idsOf(items).slice(0, ids.size)).toEqual(
        [...ids.values()].reverse(),
      );
    });
  });

  it("returns only the list fields", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx, {
        preferredTime: "Sáng mai",
        description: "Mất điện",
        adminNote: "Ghi chú",
      });

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        tx,
      );

      expect(items[0]).toEqual({
        id,
        createdAt: future(0),
        customerName: NAME,
        phone: "+84900000000",
        address: "1 Đường Thử Nghiệm",
        serviceCategory: "electrical",
        urgency: "urgent",
        preferredTime: "Sáng mai",
        status: "new",
      });
    });
  });

  it("orders requests of the same time by id, descending", async () => {
    await withRollback(async (tx) => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i += 1) ids.push(await seedRequest(tx));

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        tx,
      );

      expect(idsOf(items).slice(0, ids.length)).toEqual(
        [...ids].sort().reverse(),
      );
    });
  });

  it("pages by 20 and reports whether there is a next page", async () => {
    await withRollback(async (tx) => {
      const newestFirst: string[] = [];
      for (let second = ADMIN_PAGE_SIZE + 1; second > 0; second -= 1) {
        newestFirst.push(await seedRequest(tx, { createdAt: future(second) }));
      }
      const counts = await countRequestsByStatus(tx);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const lastPage = Math.ceil(total / ADMIN_PAGE_SIZE);
      const list = (page: number) =>
        listRepairRequests({ filter: "all", page }, tx);

      const one = await list(1);
      expect(idsOf(one.items)).toEqual(newestFirst.slice(0, ADMIN_PAGE_SIZE));
      expect(one.hasNext).toBe(true);

      const two = await list(2);
      expect(two.items[0]?.id).toBe(newestFirst[ADMIN_PAGE_SIZE]);

      const last = await list(lastPage);
      expect(last.items).toHaveLength(total - (lastPage - 1) * ADMIN_PAGE_SIZE);
      expect(last.hasNext).toBe(false);
      expect(await list(lastPage + 1)).toEqual({ items: [], hasNext: false });
    });
  });
});

describe("countRequestsByStatus", () => {
  it("adds the seeded rows to every status, zero-filled", async () => {
    await withRollback(async (tx) => {
      const baseline = await countRequestsByStatus(tx);
      expect(Object.keys(baseline).sort()).toEqual(
        [...REQUEST_STATUSES].sort(),
      );

      const expected = { ...baseline };
      for (const [index, status] of REQUEST_STATUSES.entries()) {
        for (let i = 0; i <= index; i += 1) {
          await seedRequest(tx, { status });
        }
        expected[status] += index + 1;
      }

      expect(await countRequestsByStatus(tx)).toEqual(expected);
    });
  });
});

describe("getRepairRequest", () => {
  async function seedEvent(
    tx: DbTx,
    event: Omit<typeof requestStatusEvents.$inferInsert, "changedAt">,
    changedAt: string,
  ) {
    await tx
      .insert(requestStatusEvents)
      .values({ ...event, changedAt: at(changedAt) });
  }

  it("returns the detail with its own events, newest first", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx, {
        status: "done",
        description: "Rò nước",
        adminNote: "Đã thay ống",
      });
      const other = await seedRequest(tx);
      const [low, high] = [randomUUID(), randomUUID()].sort();
      const tie = "2002-01-02 00:00:00+00";
      await seedEvent(
        tx,
        { requestId: id, fromStatus: null, toStatus: "new" },
        "2002-01-01 00:00:00+00",
      );
      await seedEvent(
        tx,
        { id: low, requestId: id, fromStatus: "new", toStatus: "contacted" },
        tie,
      );
      await seedEvent(
        tx,
        { id: high, requestId: id, fromStatus: "contacted", toStatus: "done" },
        tie,
      );
      await seedEvent(tx, { requestId: other, toStatus: "new" }, tie);

      expect(await getRepairRequest(id, tx)).toEqual({
        id,
        createdAt: future(0),
        customerName: NAME,
        phone: "+84900000000",
        address: "1 Đường Thử Nghiệm",
        serviceCategory: "electrical",
        urgency: "urgent",
        preferredTime: null,
        status: "done",
        description: "Rò nước",
        adminNote: "Đã thay ống",
        consentAt: new Date("2001-02-03T04:05:06Z"),
        updatedAt: new Date("2001-02-03T04:05:06.789Z"),
        version: SEEDED_VERSION,
        events: [
          {
            fromStatus: "contacted",
            toStatus: "done",
            changedAt: new Date("2002-01-02T00:00:00Z"),
          },
          {
            fromStatus: "new",
            toStatus: "contacted",
            changedAt: new Date("2002-01-02T00:00:00Z"),
          },
          {
            fromStatus: null,
            toStatus: "new",
            changedAt: new Date("2002-01-01T00:00:00Z"),
          },
        ],
      });
    });
  });

  it("gives the version in UTC whatever the session time zone", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx);

      await tx.execute(sql`set local time zone 'Asia/Ho_Chi_Minh'`);

      expect((await getRepairRequest(id, tx))?.version).toBe(SEEDED_VERSION);
    });
  });

  it("is null for an unknown id", async () => {
    await withRollback(async (tx) => {
      expect(await getRepairRequest(randomUUID(), tx)).toBeNull();
    });
  });
});

describe("errors", () => {
  const id = randomUUID();
  it.each([
    [
      "listRepairRequests",
      (tx: DbTx) => listRepairRequests({ filter: "new", page: 1 }, tx),
    ],
    ["countRequestsByStatus", (tx: DbTx) => countRequestsByStatus(tx)],
    ["getRepairRequest", (tx: DbTx) => getRepairRequest(id, tx)],
    [
      "updateRepairRequest",
      (tx: DbTx) =>
        updateRepairRequest(
          { id, status: "done", adminNote: NAME, version: SEEDED_VERSION },
          tx,
        ),
    ],
  ])("%s throws only the error code", async (name, run) => {
    await withRollback(async (tx) => {
      // Abort the transaction, so every later statement fails.
      await expect(tx.execute(sql`select 1 / 0`)).rejects.toThrow();

      const error: unknown = await run(tx).then(
        () => expect.fail("the query should have failed"),
        (reason: unknown) => reason,
      );

      expect(error).toMatchObject({
        message: `admin: ${name} failed`,
        code: "25P02",
      });
      expect(error).not.toHaveProperty("cause");
      const exposed = `${(error as Error).stack} ${JSON.stringify(error)}`;
      expect(exposed).not.toContain(id);
      expect(exposed).not.toContain(NAME);
    });
  });
});
