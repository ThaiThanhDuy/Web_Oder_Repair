import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { getRepairRequest } from "./requests-repo";
import {
  assignRequest,
  updateJobProgress,
  updateRepairRequest,
} from "./requests-write-repo";
import {
  NAME,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  createRollbackRunner,
  seedStaff,
} from "./requests-repo.test-helpers";

const ALL = { kind: "all" } as const;

const withRollback = createRollbackRunner();

const eventsOf = (tx: DbTx, id: string) =>
  tx
    .select({
      fromStatus: requestStatusEvents.fromStatus,
      toStatus: requestStatusEvents.toStatus,
      actorId: requestStatusEvents.actorId,
    })
    .from(requestStatusEvents)
    .where(eq(requestStatusEvents.requestId, id));

const seed = (tx: DbTx) =>
  seedRequest(tx, { status: "new", adminNote: "ghi chú cũ" });

const asAdmin = async (tx: DbTx) => {
  const actorId = await seedStaff(tx, "admin", "Quản trị");
  return { actorId, ctx: { scope: ALL, actorId } };
};

const unchangedInput = (id: string) => ({
  id,
  status: "new" as const,
  adminNote: "ghi chú cũ",
  version: SEEDED_VERSION,
});

describe("updateRepairRequest", () => {
  it("saves a status change with exactly one event", async () => {
    await withRollback(async (tx) => {
      const { actorId, ctx } = await asAdmin(tx);
      const id = await seed(tx);
      const other = await seed(tx);

      const outcome = await updateRepairRequest(
        { ...unchangedInput(id), status: "scheduled" },
        ctx,
        tx,
      );

      expect(outcome).toBe("saved");
      expect(await readRequest(tx, id)).toMatchObject({
        status: "scheduled",
        adminNote: "ghi chú cũ",
        updatedNow: true,
      });
      expect(await eventsOf(tx, id)).toEqual([
        { fromStatus: "new", toStatus: "scheduled", actorId },
      ]);
      expect((await getRepairRequest(id, ALL, tx))?.version).not.toBe(
        SEEDED_VERSION,
      );
      expect(await readRequest(tx, other)).toMatchObject({
        status: "new",
        updatedAsSeeded: true,
      });
    });
  });

  it.each(["ghi chú mới", null])(
    "saves the note %j alone without an event",
    async (adminNote) => {
      await withRollback(async (tx) => {
        const { ctx } = await asAdmin(tx);
        const id = await seed(tx);

        const outcome = await updateRepairRequest(
          { ...unchangedInput(id), adminNote },
          ctx,
          tx,
        );

        expect(outcome).toBe("saved");
        expect(await readRequest(tx, id)).toMatchObject({
          status: "new",
          adminNote,
          updatedNow: true,
        });
        expect(await eventsOf(tx, id)).toEqual([]);
      });
    },
  );

  it.each([
    ["a note", "ghi chú cũ"],
    ["no note", null],
  ])("writes nothing for the same values with %s", async (_name, note) => {
    await withRollback(async (tx) => {
      const { ctx } = await asAdmin(tx);
      const id = await seedRequest(tx, { adminNote: note });
      const before = await readRequest(tx, id);

      const outcome = await updateRepairRequest(
        { ...unchangedInput(id), adminNote: note },
        ctx,
        tx,
      );

      expect(outcome).toBe("unchanged");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(before.updatedAsSeeded).toBe(true);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it.each([
    ["one microsecond older", "2001-02-03T04:05:06.789011Z"],
    ["cut to milliseconds", "2001-02-03T04:05:06.789000Z"],
  ])("rejects a version %s", async (_name, version) => {
    await withRollback(async (tx) => {
      const { ctx } = await asAdmin(tx);
      const id = await seed(tx);
      const before = await readRequest(tx, id);

      const outcome = await updateRepairRequest(
        { id, status: "done", adminNote: "mới", version },
        ctx,
        tx,
      );

      expect(outcome).toBe("conflict");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it("rejects a second save from the same page, even with equal values", async () => {
    await withRollback(async (tx) => {
      const { ctx } = await asAdmin(tx);
      const id = await seed(tx);
      const first = { ...unchangedInput(id), status: "contacted" as const };
      expect(await updateRepairRequest(first, ctx, tx)).toBe("saved");
      const saved = await readRequest(tx, id);

      expect(await updateRepairRequest(first, ctx, tx)).toBe("conflict");
      expect(
        await updateRepairRequest({ ...first, status: "done" }, ctx, tx),
      ).toBe("conflict");

      expect(await readRequest(tx, id)).toEqual(saved);
      expect(await eventsOf(tx, id)).toHaveLength(1);
    });
  });

  it("accepts the fresh version, and reopens a closed request", async () => {
    await withRollback(async (tx) => {
      const { actorId, ctx } = await asAdmin(tx);
      const id = await seedRequest(tx, { status: "cancelled" });
      const fresh = await getRepairRequest(id, ALL, tx);

      const outcome = await updateRepairRequest(
        { id, status: "new", adminNote: null, version: fresh!.version },
        ctx,
        tx,
      );

      expect(outcome).toBe("saved");
      expect(await eventsOf(tx, id)).toEqual([
        { fromStatus: "cancelled", toStatus: "new", actorId },
      ]);
    });
  });

  it("reports an unknown id and writes nothing", async () => {
    await withRollback(async (tx) => {
      const { ctx } = await asAdmin(tx);
      const id = randomUUID();

      expect(await updateRepairRequest(unchangedInput(id), ctx, tx)).toBe(
        "not_found",
      );
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it.each([
    ["a technician", { kind: "assigned", accountId: randomUUID() }],
  ] as const)("refuses %s scope without writing", async (_name, scope) => {
    await withRollback(async (tx) => {
      const { actorId } = await asAdmin(tx);
      const id = await seed(tx);
      const before = await readRequest(tx, id);

      const outcome = await updateRepairRequest(
        { ...unchangedInput(id), status: "done" },
        { scope, actorId },
        tx,
      );

      expect(outcome).toBe("not_found");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });
});

describe("write errors", () => {
  const id = randomUUID();
  const ctx = { scope: ALL, actorId: id };
  it.each([
    [
      "updateRepairRequest",
      (tx: DbTx) =>
        updateRepairRequest(
          { id, status: "done", adminNote: NAME, version: SEEDED_VERSION },
          ctx,
          tx,
        ),
    ],
    [
      "assignRequest",
      (tx: DbTx) =>
        assignRequest({ id, assigneeId: id, version: SEEDED_VERSION }, ctx, tx),
    ],
    [
      "updateJobProgress",
      (tx: DbTx) =>
        updateJobProgress(
          { id, toStatus: "in_progress", version: SEEDED_VERSION },
          { scope: { kind: "assigned", accountId: id }, actorId: id },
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
