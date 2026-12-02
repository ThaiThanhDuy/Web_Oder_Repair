import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import type { RequestScope } from "./permissions";
import { scopeWhere } from "./request-scope";
import {
  countRequestsByStatus,
  getJob,
  listRepairRequests,
} from "./requests-repo";
import {
  createRollbackRunner,
  future,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";

const withRollback = createRollbackRunner();

const daysAgo = (days: number) => sql`now() - make_interval(days => ${days})`;

async function seedEvent(
  tx: DbTx,
  requestId: string,
  toStatus: RequestStatus,
  days: number,
) {
  await tx
    .insert(requestStatusEvents)
    .values({ requestId, toStatus, changedAt: daysAgo(days) });
}

/**
 * One technician with every kind of row around them. The ids that must show up
 * are in `visible`, the ones that must not in `hidden`.
 */
async function seedScenario(tx: DbTx) {
  const tech = await seedStaff(tx, "technician", "Thợ A");
  const other = await seedStaff(tx, "technician", "Thợ B");
  const mine = (status: RequestStatus, second: number) =>
    seedRequest(tx, { status, assignedTo: tech, createdAt: future(second) });

  const open = {
    new: await mine("new", 1),
    contacted: await mine("contacted", 2),
    scheduled: await mine("scheduled", 3),
    in_progress: await mine("in_progress", 4),
  };
  const doneRecent = await mine("done", 5);
  await seedEvent(tx, doneRecent, "done", 2);
  const cancelledRecent = await mine("cancelled", 6);
  await seedEvent(tx, cancelledRecent, "cancelled", 2);

  const doneOld = await mine("done", 7);
  await seedEvent(tx, doneOld, "done", 4);
  // Reopened and closed again: only the latest event into "done" counts.
  const doneAgain = await mine("done", 8);
  await seedEvent(tx, doneAgain, "done", 4);
  await seedEvent(tx, doneAgain, "done", 1);
  // Closed with no event into that status (legacy row): not visible.
  const doneNoEvent = await mine("done", 9);
  // The recent event went into another status, so it does not count.
  const doneOtherEvent = await mine("done", 10);
  await seedEvent(tx, doneOtherEvent, "in_progress", 1);
  await seedEvent(tx, doneOtherEvent, "done", 5);

  const unassigned = await seedRequest(tx, { createdAt: future(11) });
  const foreign = await seedRequest(tx, {
    assignedTo: other,
    createdAt: future(12),
  });

  return {
    scope: { kind: "assigned", accountId: tech } as RequestScope,
    visible: [...Object.values(open), doneRecent, cancelledRecent, doneAgain],
    hidden: [doneOld, doneNoEvent, doneOtherEvent, unassigned, foreign],
    open,
    doneRecent,
    cancelledRecent,
    doneAgain,
  };
}

const idsOf = (items: { id: string }[]) => items.map((item) => item.id);

describe("scopeWhere", () => {
  it("is no condition for all", () => {
    expect(scopeWhere({ kind: "all" })).toBeUndefined();
  });
});

describe("technician scope", () => {
  it("lists assigned open jobs and recently closed ones, newest first", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);

      const { items, hasNext } = await listRepairRequests(
        { filter: "all", page: 1 },
        s.scope,
        tx,
      );

      expect(idsOf(items)).toEqual([...s.visible].reverse());
      expect(hasNext).toBe(false);
      for (const id of s.hidden) expect(idsOf(items)).not.toContain(id);
      expect(items.every((item) => item.assigneeName === "Thợ A")).toBe(true);
    });
  });

  it("applies the status filters inside the scope", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);
      const list = (filter: "open" | "done" | "cancelled") =>
        listRepairRequests({ filter, page: 1 }, s.scope, tx);

      expect(idsOf((await list("open")).items)).toEqual(
        Object.values(s.open).reverse(),
      );
      expect(idsOf((await list("done")).items)).toEqual([
        s.doneAgain,
        s.doneRecent,
      ]);
      expect(idsOf((await list("cancelled")).items)).toEqual([
        s.cancelledRecent,
      ]);
    });
  });

  it("counts only the visible jobs", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);

      const counts = await countRequestsByStatus(s.scope, tx);

      expect(counts).toEqual({
        new: 1,
        contacted: 1,
        scheduled: 1,
        in_progress: 1,
        done: 2,
        cancelled: 1,
      });
      expect(Object.keys(counts).sort()).toEqual([...REQUEST_STATUSES].sort());
    });
  });

  it("sees nothing when nothing is assigned", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Trống");
      await seedRequest(tx);

      const scope: RequestScope = { kind: "assigned", accountId: tech };

      expect(
        await listRepairRequests({ filter: "all", page: 1 }, scope, tx),
      ).toEqual({ items: [], hasNext: false });
      expect(
        Object.values(await countRequestsByStatus(scope, tx)).every(
          (n) => n === 0,
        ),
      ).toBe(true);
    });
  });
});

describe("getJob", () => {
  it("returns the job fields and nothing internal", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);
      await tx.execute(
        sql`update repair_requests set description = 'Rò nước', admin_note = 'bí mật'
            where id = ${s.open.new}`,
      );

      const job = await getJob(s.open.new, s.scope, tx);

      expect(job).toMatchObject({
        id: s.open.new,
        status: "new",
        description: "Rò nước",
        phone: "+84900000000",
        version: expect.stringMatching(/^\d{4}-.*\.\d{6}Z$/),
      });
      expect(JSON.stringify(job)).not.toContain("bí mật");
      expect(job).not.toHaveProperty("adminNote");
      expect(job).not.toHaveProperty("consentAt");
    });
  });

  it("follows the visibility window", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);

      for (const id of s.visible) {
        expect((await getJob(id, s.scope, tx))?.id).toBe(id);
      }
      for (const id of s.hidden) {
        expect(await getJob(id, s.scope, tx)).toBeNull();
      }
      expect(await getJob(randomUUID(), s.scope, tx)).toBeNull();
    });
  });

  it("is null for a job assigned to someone else", async () => {
    await withRollback(async (tx) => {
      const s = await seedScenario(tx);
      const stranger = await seedStaff(tx, "technician", "Thợ C");

      const scope: RequestScope = { kind: "assigned", accountId: stranger };

      expect(await getJob(s.open.new, scope, tx)).toBeNull();
    });
  });

  it("is null for the all scope, without a query", async () => {
    const select = vi.fn();
    const fake = { select } as unknown as DbTx;

    expect(await getJob(randomUUID(), { kind: "all" }, fake)).toBeNull();
    expect(select).not.toHaveBeenCalled();
  });
});
