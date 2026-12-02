import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { getRepairRequest } from "./requests-repo";
import {
  createRollbackRunner,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { assignRequest } from "./requests-write-repo";

const ALL = { kind: "all" } as const;

const withRollback = createRollbackRunner();

const assignedTo = async (tx: DbTx, id: string) => {
  const [row] = await tx
    .select({ assignedTo: repairRequests.assignedTo })
    .from(repairRequests)
    .where(eq(repairRequests.id, id));
  return row!.assignedTo;
};

const assignmentEvents = (tx: DbTx, id: string) =>
  tx
    .select({
      from: requestAssignmentEvents.fromAccountId,
      to: requestAssignmentEvents.toAccountId,
      actorId: requestAssignmentEvents.actorId,
    })
    .from(requestAssignmentEvents)
    .where(eq(requestAssignmentEvents.requestId, id));

const statusEventCount = async (tx: DbTx, id: string) =>
  (
    await tx
      .select({ id: requestStatusEvents.id })
      .from(requestStatusEvents)
      .where(eq(requestStatusEvents.requestId, id))
  ).length;

async function setup(tx: DbTx) {
  const actorId = await seedStaff(tx, "admin", "Quản trị");
  const tech = await seedStaff(tx, "technician", "Thợ Một");
  const id = await seedRequest(tx, { status: "contacted" });
  return { actorId, tech, id, ctx: { scope: ALL, actorId } };
}

describe("assignRequest", () => {
  it("assigns, records who did it, and moves updated_at", async () => {
    await withRollback(async (tx) => {
      const { actorId, tech, id, ctx } = await setup(tx);
      const other = await seedRequest(tx);

      const outcome = await assignRequest(
        { id, assigneeId: tech, version: SEEDED_VERSION },
        ctx,
        tx,
      );

      expect(outcome).toBe("saved");
      expect(await assignedTo(tx, id)).toBe(tech);
      expect(await assignmentEvents(tx, id)).toEqual([
        { from: null, to: tech, actorId },
      ]);
      expect(await readRequest(tx, id)).toMatchObject({
        status: "contacted",
        updatedNow: true,
      });
      expect(await statusEventCount(tx, id)).toBe(0);
      expect((await getRepairRequest(id, ALL, tx))?.version).not.toBe(
        SEEDED_VERSION,
      );
      expect(await assignedTo(tx, other)).toBeNull();
      expect(await readRequest(tx, other)).toMatchObject({
        updatedAsSeeded: true,
      });
    });
  });

  it("reassigns, then unassigns, with one event each", async () => {
    await withRollback(async (tx) => {
      const { actorId, tech, id, ctx } = await setup(tx);
      const second = await seedStaff(tx, "technician", "Thợ Hai");
      await assignRequest(
        { id, assigneeId: tech, version: SEEDED_VERSION },
        ctx,
        tx,
      );
      let detail = await getRepairRequest(id, ALL, tx);

      expect(
        await assignRequest(
          { id, assigneeId: second, version: detail!.version },
          ctx,
          tx,
        ),
      ).toBe("saved");
      detail = await getRepairRequest(id, ALL, tx);
      expect(
        await assignRequest(
          { id, assigneeId: null, version: detail!.version },
          ctx,
          tx,
        ),
      ).toBe("saved");

      expect(await assignedTo(tx, id)).toBeNull();
      const events = await assignmentEvents(tx, id);
      expect(events).toHaveLength(3);
      expect(events).toEqual(
        expect.arrayContaining([
          { from: null, to: tech, actorId },
          { from: tech, to: second, actorId },
          { from: second, to: null, actorId },
        ]),
      );
    });
  });

  it.each(["same technician", "nobody"])(
    "writes nothing for %s again",
    async (which) => {
      await withRollback(async (tx) => {
        const { tech, id, ctx } = await setup(tx);
        const assigneeId = which === "nobody" ? null : tech;
        if (assigneeId) {
          await tx
            .update(repairRequests)
            .set({ assignedTo: assigneeId })
            .where(eq(repairRequests.id, id));
        }
        const current = await getRepairRequest(id, ALL, tx);
        const before = await readRequest(tx, id);

        const outcome = await assignRequest(
          { id, assigneeId, version: current!.version },
          ctx,
          tx,
        );

        expect(outcome).toBe("unchanged");
        expect(await readRequest(tx, id)).toEqual(before);
        expect(await assignmentEvents(tx, id)).toEqual([]);
      });
    },
  );

  it("rejects a stale version without writing", async () => {
    await withRollback(async (tx) => {
      const { tech, id, ctx } = await setup(tx);
      const before = await readRequest(tx, id);

      const outcome = await assignRequest(
        { id, assigneeId: tech, version: "2001-02-03T04:05:06.789011Z" },
        ctx,
        tx,
      );

      expect(outcome).toBe("conflict");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await assignedTo(tx, id)).toBeNull();
      expect(await assignmentEvents(tx, id)).toEqual([]);
    });
  });

  it("reports an unknown request and writes nothing", async () => {
    await withRollback(async (tx) => {
      const { tech, ctx } = await setup(tx);
      const id = randomUUID();

      expect(
        await assignRequest(
          { id, assigneeId: tech, version: SEEDED_VERSION },
          ctx,
          tx,
        ),
      ).toBe("not_found");
      expect(await assignmentEvents(tx, id)).toEqual([]);
    });
  });

  it.each([
    ["a collaborator", "collaborator", false],
    ["an admin", "admin", false],
    ["a disabled technician", "technician", true],
  ] as const)("refuses %s as assignee", async (_name, role, disabled) => {
    await withRollback(async (tx) => {
      const { id, ctx } = await setup(tx);
      const assigneeId = await seedStaff(tx, role, "Người khác", {
        disabledAt: disabled ? new Date() : null,
      });
      const before = await readRequest(tx, id);

      const outcome = await assignRequest(
        { id, assigneeId, version: SEEDED_VERSION },
        ctx,
        tx,
      );

      expect(outcome).toBe("invalid_assignee");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await assignedTo(tx, id)).toBeNull();
      expect(await assignmentEvents(tx, id)).toEqual([]);
    });
  });

  it("refuses an unknown account id as assignee", async () => {
    await withRollback(async (tx) => {
      const { id, ctx } = await setup(tx);

      expect(
        await assignRequest(
          { id, assigneeId: randomUUID(), version: SEEDED_VERSION },
          ctx,
          tx,
        ),
      ).toBe("invalid_assignee");
      expect(await assignedTo(tx, id)).toBeNull();
      expect(await assignmentEvents(tx, id)).toEqual([]);
    });
  });

  it("answers not_found for a technician scope, without writing", async () => {
    await withRollback(async (tx) => {
      const { actorId, tech, id } = await setup(tx);
      const before = await readRequest(tx, id);

      const outcome = await assignRequest(
        { id, assigneeId: tech, version: SEEDED_VERSION },
        { scope: { kind: "assigned", accountId: tech }, actorId },
        tx,
      );

      expect(outcome).toBe("not_found");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await assignmentEvents(tx, id)).toEqual([]);
    });
  });

  it("keeps a disabled technician's old assignment on other requests", async () => {
    await withRollback(async (tx) => {
      const { id, ctx } = await setup(tx);
      const old = await seedStaff(tx, "technician", "Thợ Cũ");
      await tx
        .update(repairRequests)
        .set({ assignedTo: old })
        .where(eq(repairRequests.id, id));
      await tx.execute(
        sql`update staff_accounts set disabled_at = now() where id = ${old}`,
      );
      const current = await getRepairRequest(id, ALL, tx);

      // Taking the job back from a disabled technician is allowed.
      expect(
        await assignRequest(
          { id, assigneeId: null, version: current!.version },
          ctx,
          tx,
        ),
      ).toBe("saved");
      expect(await assignmentEvents(tx, id)).toEqual([
        { from: old, to: null, actorId: ctx.actorId },
      ]);
    });
  });
});
