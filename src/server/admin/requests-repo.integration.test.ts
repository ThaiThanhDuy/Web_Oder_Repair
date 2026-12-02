import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_PAGE_SIZE, OPEN_STATUSES } from "@/lib/admin";
import { REQUEST_STATUSES } from "@/lib/booking";
import {
  requestAssignmentEvents,
  requestStatusEvents,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import {
  countRequestsByStatus,
  getJob,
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
  seedStaff,
  createRollbackRunner,
} from "./requests-repo.test-helpers";

const ALL = { kind: "all" } as const;

const withRollback = createRollbackRunner();

const idsOf = (items: { id: string }[]) => items.map((item) => item.id);

describe("listRepairRequests", () => {
  it("lists open requests newest first, without done and cancelled", async () => {
    await withRollback(async (tx) => {
      const ids = await seedEachStatus(tx, REQUEST_STATUSES);

      const { items } = await listRepairRequests(
        { filter: "open", page: 1 },
        ALL,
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
        ALL,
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
        ALL,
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
        ALL,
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
        assigneeName: null,
      });
    });
  });

  it("gives the assignee's name, or null when unassigned", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Năm");
      const assigned = await seedRequest(tx, {
        assignedTo: tech,
        createdAt: future(2),
      });
      const free = await seedRequest(tx, { createdAt: future(1) });

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        ALL,
        tx,
      );

      expect(items.slice(0, 2)).toMatchObject([
        { id: assigned, assigneeName: "Thợ Năm" },
        { id: free, assigneeName: null },
      ]);
    });
  });

  it("orders requests of the same time by id, descending", async () => {
    await withRollback(async (tx) => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i += 1) ids.push(await seedRequest(tx));

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        ALL,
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
      const counts = await countRequestsByStatus(ALL, tx);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const lastPage = Math.ceil(total / ADMIN_PAGE_SIZE);
      const list = (page: number) =>
        listRepairRequests({ filter: "all", page }, ALL, tx);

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
      const baseline = await countRequestsByStatus(ALL, tx);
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

      expect(await countRequestsByStatus(ALL, tx)).toEqual(expected);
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

  it("returns the detail with its own timeline, newest first", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Ba");
      const lead = await seedStaff(tx, "collaborator", "Cô Tư");
      const id = await seedRequest(tx, {
        status: "done",
        description: "Rò nước",
        adminNote: "Đã thay ống",
        assignedTo: tech,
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
        {
          id: low,
          requestId: id,
          fromStatus: "new",
          toStatus: "contacted",
          actorId: lead,
        },
        tie,
      );
      await seedEvent(
        tx,
        {
          id: high,
          requestId: id,
          fromStatus: "contacted",
          toStatus: "done",
          actorId: tech,
        },
        tie,
      );
      await seedEvent(tx, { requestId: other, toStatus: "new" }, tie);
      // Same instant as the status events: the status rows come first.
      await tx.insert(requestAssignmentEvents).values({
        requestId: id,
        fromAccountId: null,
        toAccountId: tech,
        actorId: lead,
        changedAt: at(tie),
      });
      await tx.insert(requestAssignmentEvents).values({
        requestId: id,
        fromAccountId: tech,
        toAccountId: null,
        actorId: null,
        changedAt: at("2002-01-03 00:00:00+00"),
      });

      expect(await getRepairRequest(id, ALL, tx)).toEqual({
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
        assigneeName: "Thợ Ba",
        assignee: { id: tech, displayName: "Thợ Ba", disabled: false },
        timeline: [
          {
            kind: "assignment",
            fromName: "Thợ Ba",
            toName: null,
            actorName: null,
            at: new Date("2002-01-03T00:00:00Z"),
          },
          {
            kind: "status",
            fromStatus: "contacted",
            toStatus: "done",
            actorName: "Thợ Ba",
            at: new Date("2002-01-02T00:00:00Z"),
          },
          {
            kind: "status",
            fromStatus: "new",
            toStatus: "contacted",
            actorName: "Cô Tư",
            at: new Date("2002-01-02T00:00:00Z"),
          },
          {
            kind: "assignment",
            fromName: null,
            toName: "Thợ Ba",
            actorName: "Cô Tư",
            at: new Date("2002-01-02T00:00:00Z"),
          },
          {
            kind: "status",
            fromStatus: null,
            toStatus: "new",
            actorName: null,
            at: new Date("2002-01-01T00:00:00Z"),
          },
        ],
      });
    });
  });

  it("flags a disabled assignee and has no assignee when unassigned", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Cũ", {
        disabledAt: new Date(),
      });
      const assigned = await seedRequest(tx, { assignedTo: tech });
      const free = await seedRequest(tx);

      expect((await getRepairRequest(assigned, ALL, tx))?.assignee).toEqual({
        id: tech,
        displayName: "Thợ Cũ",
        disabled: true,
      });
      const detail = await getRepairRequest(free, ALL, tx);
      expect(detail?.assignee).toBeNull();
      expect(detail?.timeline).toEqual([]);
    });
  });

  it("orders events of one millisecond by microsecond", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx);
      const first = "2002-01-01 00:00:00.000100+00";
      const second = "2002-01-01 00:00:00.000900+00";
      await seedEvent(tx, { requestId: id, toStatus: "new" }, first);
      await tx.insert(requestAssignmentEvents).values({
        requestId: id,
        changedAt: at(second),
      });

      const kinds = (await getRepairRequest(id, ALL, tx))?.timeline.map(
        (event) => event.kind,
      );
      expect(kinds).toEqual(["assignment", "status"]);
    });
  });

  it("is null for the assigned scope, without a query", async () => {
    const select = vi.fn();
    const fake = { select } as unknown as DbTx;

    expect(
      await getRepairRequest(
        randomUUID(),
        { kind: "assigned", accountId: randomUUID() },
        fake,
      ),
    ).toBeNull();
    expect(select).not.toHaveBeenCalled();
  });

  it("gives the version in UTC whatever the session time zone", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx);

      await tx.execute(sql`set local time zone 'Asia/Ho_Chi_Minh'`);

      expect((await getRepairRequest(id, ALL, tx))?.version).toBe(
        SEEDED_VERSION,
      );
    });
  });

  it("is null for an unknown id", async () => {
    await withRollback(async (tx) => {
      expect(await getRepairRequest(randomUUID(), ALL, tx)).toBeNull();
    });
  });
});

describe("errors", () => {
  const id = randomUUID();
  it.each([
    [
      "listRepairRequests",
      (tx: DbTx) => listRepairRequests({ filter: "new", page: 1 }, ALL, tx),
    ],
    ["countRequestsByStatus", (tx: DbTx) => countRequestsByStatus(ALL, tx)],
    ["getRepairRequest", (tx: DbTx) => getRepairRequest(id, ALL, tx)],
    [
      "getJob",
      (tx: DbTx) => getJob(id, { kind: "assigned", accountId: id }, tx),
    ],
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
