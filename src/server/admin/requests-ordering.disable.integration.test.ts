import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import {
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { setAccountDisabled, updateStaffAccount } from "./account-admin-repo";
import type { RequestScope } from "./permissions";
import { getJob } from "./requests-repo";
import {
  createRollbackRunner,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { assignRequest, updateJobProgress } from "./requests-write-repo";

// The same ordering idea for account changes against assignments: account rows
// are locked before request rows, so whichever comes second sees the first.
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

describe("assigning against disabling the same technician", () => {
  it("frees the job when the disable comes after the assignment", async () => {
    await withRollback(async (tx) => {
      const { admin, two, office } = await setup(tx);
      const id = await seedRequest(tx, { status: "new" });

      expect(
        await assignRequest(
          { id, assigneeId: two, version: SEEDED_VERSION },
          office,
          tx,
        ),
      ).toBe("saved");
      expect(
        await setAccountDisabled({ id: two, disabled: true }, admin, tx),
      ).toBe("saved");

      expect((await stateOf(tx, id)).assignedTo).toBeNull();
      expect((await countOf(tx, id)).assignment).toBe(2);
    });
  });

  it("refuses the assignment when the disable came first", async () => {
    await withRollback(async (tx) => {
      const { admin, two, office } = await setup(tx);
      const id = await seedRequest(tx, { status: "new" });

      expect(
        await setAccountDisabled({ id: two, disabled: true }, admin, tx),
      ).toBe("saved");
      expect(
        await assignRequest(
          { id, assigneeId: two, version: SEEDED_VERSION },
          office,
          tx,
        ),
      ).toBe("invalid_assignee");

      expect((await stateOf(tx, id)).assignedTo).toBeNull();
      expect(await countOf(tx, id)).toEqual({ status: 0, assignment: 0 });
    });
  });

  it("refuses the assignment when the technician was made a collaborator first", async () => {
    await withRollback(async (tx) => {
      const { admin, two, office } = await setup(tx);
      const id = await seedRequest(tx, { status: "new" });

      await updateStaffAccount(
        { id: two, displayName: "Thợ Hai", role: "collaborator" },
        admin,
        tx,
      );

      expect(
        await assignRequest(
          { id, assigneeId: two, version: SEEDED_VERSION },
          office,
          tx,
        ),
      ).toBe("invalid_assignee");
    });
  });

  it("a technician disabled meanwhile cannot reopen a kept done job (in-flight request)", async () => {
    await withRollback(async (tx) => {
      const { admin, one, desk } = await setup(tx, "done");
      const id = await seedRequest(tx, { status: "done", assignedTo: one });
      await tx
        .insert(requestStatusEvents)
        .values({ requestId: id, toStatus: "done" });
      const version = (await getJob(id, assignedScope(one), tx))!.version;
      // The request passed requireAdmin() just before the disable committed.
      await setAccountDisabled({ id: one, disabled: true }, admin, tx);

      const outcome = await updateJobProgress(
        { id, toStatus: "in_progress", version },
        desk(one),
        tx,
      );

      // The repository refuses work for a disabled account.
      expect(outcome).toBe("not_found");
    });
  });

  it("a technician changed to another role meanwhile cannot reopen a kept done job", async () => {
    await withRollback(async (tx) => {
      const { one, desk } = await setup(tx, "done");
      const id = await seedRequest(tx, { status: "done", assignedTo: one });
      await tx
        .insert(requestStatusEvents)
        .values({ requestId: id, toStatus: "done" });
      const version = (await getJob(id, assignedScope(one), tx))!.version;
      // Role changed in the same transaction; the job row is left assigned, so
      // only the actor lock can refuse the move.
      await tx
        .update(staffAccounts)
        .set({ role: "collaborator" })
        .where(eq(staffAccounts.id, one));

      const outcome = await updateJobProgress(
        { id, toStatus: "in_progress", version },
        desk(one),
        tx,
      );

      expect(outcome).toBe("not_found");
      expect((await stateOf(tx, id)).status).toBe("done");
      expect((await countOf(tx, id)).status).toBe(1);
    });
  });
});
