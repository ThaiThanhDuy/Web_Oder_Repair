import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import {
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import type { RequestScope } from "./permissions";
import { getJob, getRepairRequest, listRepairRequests } from "./requests-repo";
import {
  createRollbackRunner,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import {
  assignRequest,
  updateJobProgress,
  updateRepairRequest,
} from "./requests-write-repo";

// Two people acting on the same request, one after the other, each holding the
// page they loaded first. Real simultaneity needs committed rows (not allowed
// here), so these play both orders of the result of the row locks: the second
// caller always sees the first one's committed state. Never write twice with a
// fresh version inside one test transaction: `now()` is fixed there, so the
// version would not move.
const withRollback = createRollbackRunner();

const ALL = { kind: "all" } as const;
const assignedScope = (accountId: string): RequestScope => ({
  kind: "assigned",
  accountId,
});

async function setup(tx: DbTx, status: RequestStatus = "contacted") {
  const admin = await seedStaff(tx, "admin", "Quản trị");
  const one = await seedStaff(tx, "technician", "Thợ Một");
  const two = await seedStaff(tx, "technician", "Thợ Hai");
  const id = await seedRequest(tx, { status, assignedTo: one });
  const office = { scope: ALL, actorId: admin };
  const desk = (accountId: string) => ({
    scope: assignedScope(accountId),
    actorId: accountId,
  });
  return { admin, one, two, id, office, desk };
}

const stateOf = async (tx: DbTx, id: string) =>
  (
    await tx
      .select({
        status: repairRequests.status,
        assignedTo: repairRequests.assignedTo,
      })
      .from(repairRequests)
      .where(eq(repairRequests.id, id))
  )[0]!;

const countOf = async (tx: DbTx, id: string) => ({
  status: (
    await tx
      .select({ id: requestStatusEvents.id })
      .from(requestStatusEvents)
      .where(eq(requestStatusEvents.requestId, id))
  ).length,
  assignment: (
    await tx
      .select({ id: requestAssignmentEvents.id })
      .from(requestAssignmentEvents)
      .where(eq(requestAssignmentEvents.requestId, id))
  ).length,
});

describe("one request, two pages open (shared version)", () => {
  it("refuses an assignment made from a page that predates a status change", async () => {
    await withRollback(async (tx) => {
      const { id, two, office } = await setup(tx);
      const saved = await updateRepairRequest(
        { id, status: "scheduled", adminNote: null, version: SEEDED_VERSION },
        office,
        tx,
      );
      const late = await assignRequest(
        { id, assigneeId: two, version: SEEDED_VERSION },
        office,
        tx,
      );

      expect([saved, late]).toEqual(["saved", "conflict"]);
      expect((await stateOf(tx, id)).assignedTo).not.toBe(two);
      expect(await countOf(tx, id)).toEqual({ status: 1, assignment: 0 });
    });
  });

  it("refuses a status change made from a page that predates an assignment", async () => {
    await withRollback(async (tx) => {
      const { id, two, office } = await setup(tx);
      const saved = await assignRequest(
        { id, assigneeId: two, version: SEEDED_VERSION },
        office,
        tx,
      );
      const late = await updateRepairRequest(
        { id, status: "done", adminNote: "xong", version: SEEDED_VERSION },
        office,
        tx,
      );

      expect([saved, late]).toEqual(["saved", "conflict"]);
      expect(await stateOf(tx, id)).toEqual({
        status: "contacted",
        assignedTo: two,
      });
      expect((await readRequest(tx, id)).adminNote).toBeNull();
    });
  });

  it("refuses a technician's tap on a page that predates an office edit, then accepts it fresh", async () => {
    await withRollback(async (tx) => {
      const { id, one, office, desk } = await setup(tx);
      await updateRepairRequest(
        {
          id,
          status: "scheduled",
          adminNote: "hẹn 9h",
          version: SEEDED_VERSION,
        },
        office,
        tx,
      );

      const stale = await updateJobProgress(
        { id, toStatus: "in_progress", version: SEEDED_VERSION },
        desk(one),
        tx,
      );
      const fresh = (await getJob(id, assignedScope(one), tx))!;
      const retry = await updateJobProgress(
        { id, toStatus: "in_progress", version: fresh.version },
        desk(one),
        tx,
      );

      expect([stale, retry]).toEqual(["conflict", "saved"]);
      expect(fresh.status).toBe("scheduled");
      expect((await stateOf(tx, id)).status).toBe("in_progress");
    });
  });

  it("lets only the first of two collaborators assign, whoever is first", async () => {
    await withRollback(async (tx) => {
      const { one, two, office } = await setup(tx);
      for (const [first, second] of [
        [one, two],
        [two, one],
      ] as const) {
        const id = await seedRequest(tx, { status: "new" });
        const a = await assignRequest(
          { id, assigneeId: first, version: SEEDED_VERSION },
          office,
          tx,
        );
        const b = await assignRequest(
          { id, assigneeId: second, version: SEEDED_VERSION },
          office,
          tx,
        );

        expect([a, b]).toEqual(["saved", "conflict"]);
        expect((await stateOf(tx, id)).assignedTo).toBe(first);
        expect((await countOf(tx, id)).assignment).toBe(1);
      }
    });
  });

  it("records a double submit of the same assignment once", async () => {
    await withRollback(async (tx) => {
      const { two, office } = await setup(tx);
      const id = await seedRequest(tx, { status: "new" });
      const form = { id, assigneeId: two, version: SEEDED_VERSION };

      expect(await assignRequest(form, office, tx)).toBe("saved");
      expect(await assignRequest(form, office, tx)).toBe("conflict");

      const fresh = (await getRepairRequest(id, ALL, tx))!.version;
      expect(await assignRequest({ ...form, version: fresh }, office, tx)).toBe(
        "unchanged",
      );
      expect((await countOf(tx, id)).assignment).toBe(1);
    });
  });
});

describe("reassignment takes access away at the next request", () => {
  it.each([
    ["reassigned to a colleague", (two: string) => two],
    ["taken back (unassigned)", () => null],
  ])("when the job is %s", async (_name, to) => {
    await withRollback(async (tx) => {
      const { id, one, two, office, desk } = await setup(tx, "in_progress");
      const before = await readRequest(tx, id);
      expect(await getJob(id, assignedScope(one), tx)).not.toBeNull();

      await assignRequest(
        { id, assigneeId: to(two), version: SEEDED_VERSION },
        office,
        tx,
      );

      // The old technician's page still shows the old version: not_found wins
      // over conflict, so nothing tells them the job still exists.
      expect(await getJob(id, assignedScope(one), tx)).toBeNull();
      const list = await listRepairRequests(
        { filter: "all", page: 1 },
        assignedScope(one),
        tx,
      );
      expect(list.items.map((i) => i.id)).not.toContain(id);
      expect(
        await updateJobProgress(
          { id, toStatus: "done", version: SEEDED_VERSION },
          desk(one),
          tx,
        ),
      ).toBe("not_found");
      const after = await readRequest(tx, id);
      expect(after.status).toBe(before.status);
      expect((await countOf(tx, id)).status).toBe(0);
      expect(!!(await getJob(id, assignedScope(two), tx))).toBe(
        to(two) !== null,
      );
    });
  });

  it("refuses a reassignment made from a page that predates the technician's progress", async () => {
    await withRollback(async (tx) => {
      const { id, one, two, office, desk } = await setup(tx, "scheduled");
      const moved = await updateJobProgress(
        { id, toStatus: "in_progress", version: SEEDED_VERSION },
        desk(one),
        tx,
      );
      const late = await assignRequest(
        { id, assigneeId: two, version: SEEDED_VERSION },
        office,
        tx,
      );

      expect([moved, late]).toEqual(["saved", "conflict"]);
      expect(await stateOf(tx, id)).toEqual({
        status: "in_progress",
        assignedTo: one,
      });
    });
  });
});
