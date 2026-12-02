import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { TECH_TRANSITIONS } from "@/lib/staff";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { getJob } from "./requests-repo";
import {
  createRollbackRunner,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { updateJobProgress } from "./requests-write-repo";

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

const scopeOf = (accountId: string) =>
  ({ kind: "assigned", accountId }) as const;

const transitions = REQUEST_STATUSES.flatMap((from) =>
  REQUEST_STATUSES.map((to) => [from, to] as const),
);

describe("updateJobProgress", () => {
  it.each(transitions)("%s -> %s", async (from, to) => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const id = await seedRequest(tx, { status: from, assignedTo: tech });
      // A closed job is visible only through its recent closing event.
      await tx
        .insert(requestStatusEvents)
        .values({ requestId: id, fromStatus: "new", toStatus: from });
      const before = await readRequest(tx, id);
      const allowed = TECH_TRANSITIONS[from].includes(to);

      const outcome = await updateJobProgress(
        { id, toStatus: to, version: SEEDED_VERSION },
        { scope: scopeOf(tech), actorId: tech },
        tx,
      );

      if (allowed) {
        expect(outcome).toBe("saved");
        expect(await readRequest(tx, id)).toMatchObject({
          status: to,
          updatedNow: true,
        });
        expect(await eventsOf(tx, id)).toContainEqual({
          fromStatus: from,
          toStatus: to,
          actorId: tech,
        });
        expect(await eventsOf(tx, id)).toHaveLength(2);
      } else {
        expect(outcome).toBe("not_allowed");
        expect(await readRequest(tx, id)).toEqual(before);
        expect(await eventsOf(tx, id)).toHaveLength(1);
      }
    });
  });

  it("rejects a stale version before looking at the move", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const id = await seedRequest(tx, { status: "new", assignedTo: tech });
      const before = await readRequest(tx, id);

      const outcome = await updateJobProgress(
        {
          id,
          toStatus: "in_progress",
          version: "2001-02-03T04:05:06.789011Z",
        },
        { scope: scopeOf(tech), actorId: tech },
        tx,
      );

      expect(outcome).toBe("conflict");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it("rejects a second tap from the same page", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const id = await seedRequest(tx, { status: "new", assignedTo: tech });
      const ctx = { scope: scopeOf(tech), actorId: tech };
      const input = {
        id,
        toStatus: "in_progress",
        version: SEEDED_VERSION,
      } as const;

      expect(await updateJobProgress(input, ctx, tx)).toBe("saved");
      expect(await updateJobProgress(input, ctx, tx)).toBe("conflict");

      expect(await eventsOf(tx, id)).toHaveLength(1);
      const fresh = await getJob(id, ctx.scope, tx);
      expect(fresh?.status).toBe("in_progress");
    });
  });

  it.each([
    ["an unassigned request", () => null],
    ["another technician's job", (other: string) => other],
  ])("answers not_found for %s and writes nothing", async (_name, owner) => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const other = await seedStaff(tx, "technician", "Thợ Hai");
      const id = await seedRequest(tx, {
        status: "new",
        assignedTo: owner(other),
      });
      const before = await readRequest(tx, id);

      const outcome = await updateJobProgress(
        { id, toStatus: "in_progress", version: SEEDED_VERSION },
        { scope: scopeOf(tech), actorId: tech },
        tx,
      );

      expect(outcome).toBe("not_found");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it("answers not_found for a closed job outside the visibility window", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      // `done` with no recent done event: invisible, so not movable either.
      const id = await seedRequest(tx, { status: "done", assignedTo: tech });
      const before = await readRequest(tx, id);

      const outcome = await updateJobProgress(
        { id, toStatus: "in_progress", version: SEEDED_VERSION },
        { scope: scopeOf(tech), actorId: tech },
        tx,
      );

      expect(outcome).toBe("not_found");
      expect(await readRequest(tx, id)).toEqual(before);
    });
  });

  it("answers not_found for an unknown id", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");

      expect(
        await updateJobProgress(
          {
            id: randomUUID(),
            toStatus: "in_progress",
            version: SEEDED_VERSION,
          },
          { scope: scopeOf(tech), actorId: tech },
          tx,
        ),
      ).toBe("not_found");
    });
  });

  it("refuses scope all, without writing", async () => {
    await withRollback(async (tx) => {
      const admin = await seedStaff(tx, "admin", "Quản trị");
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const id = await seedRequest(tx, { status: "new", assignedTo: tech });
      const before = await readRequest(tx, id);

      const outcome = await updateJobProgress(
        { id, toStatus: "in_progress", version: SEEDED_VERSION },
        { scope: { kind: "all" }, actorId: admin },
        tx,
      );

      expect(outcome).toBe("not_found");
      expect(await readRequest(tx, id)).toEqual(before);
      expect(await eventsOf(tx, id)).toEqual([]);
    });
  });

  it("keeps a finished job visible to its technician for the window", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ Một");
      const id = await seedRequest(tx, {
        status: "in_progress",
        assignedTo: tech,
      });
      const ctx = { scope: scopeOf(tech), actorId: tech };

      expect(
        await updateJobProgress(
          { id, toStatus: "done", version: SEEDED_VERSION },
          ctx,
          tx,
        ),
      ).toBe("saved");

      expect(
        (await getJob(id, ctx.scope, tx))?.status satisfies
          RequestStatus | undefined,
      ).toBe("done");
    });
  });
});
