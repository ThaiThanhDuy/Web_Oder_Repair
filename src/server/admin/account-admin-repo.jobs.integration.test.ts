import { randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";
import { OPEN_STATUSES } from "@/lib/admin";
import { repairRequests, requestAssignmentEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { setAccountDisabled, updateStaffAccount } from "./account-admin-repo";
import {
  createRollbackRunner,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { assignRequest } from "./requests-write-repo";
import { createSessionRow, findValidSession } from "./sessions-repo";

// Decision 6: disabling an account (or moving a technician to another role)
// frees its OPEN jobs only, ends its sessions, and re-enabling restores none of
// it. Every case rolls back; rows are seeded here (year-2999 requests).
const withRollback = createRollbackRunner();

const CLOSED: RequestStatus[] = REQUEST_STATUSES.filter(
  (s) => !(OPEN_STATUSES as readonly string[]).includes(s),
);

const eventsOf = (tx: DbTx, id: string) =>
  tx
    .select({
      from: requestAssignmentEvents.fromAccountId,
      to: requestAssignmentEvents.toAccountId,
      actorId: requestAssignmentEvents.actorId,
    })
    .from(requestAssignmentEvents)
    .where(eq(requestAssignmentEvents.requestId, id));

const ownerOf = async (tx: DbTx, id: string) =>
  (
    await tx
      .select({ assignedTo: repairRequests.assignedTo })
      .from(repairRequests)
      .where(eq(repairRequests.id, id))
  )[0]!.assignedTo;

async function login(tx: DbTx, accountId: string): Promise<string> {
  const tokenHash = randomBytes(32).toString("hex");
  await createSessionRow(tokenHash, accountId, tx);
  return tokenHash;
}

/** A technician with one job per status, a colleague's job and a free one. */
async function scenario(tx: DbTx) {
  const actor = await seedStaff(tx, "admin", "Quản trị");
  const tech = await seedStaff(tx, "technician", "Thợ An");
  const colleague = await seedStaff(tx, "technician", "Thợ Bình");
  const mine = new Map<RequestStatus, string>();
  for (const status of REQUEST_STATUSES) {
    mine.set(status, await seedRequest(tx, { status, assignedTo: tech }));
  }
  const theirs = await seedRequest(tx, {
    status: "new",
    assignedTo: colleague,
  });
  const free = await seedRequest(tx, { status: "new" });
  return { actor, tech, colleague, mine, theirs, free };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

/** The effect on the technician's jobs, whatever caused it. */
async function expectOpenJobsFreed(tx: DbTx, s: Scenario) {
  for (const status of OPEN_STATUSES) {
    const id = s.mine.get(status)!;
    expect(await ownerOf(tx, id), status).toBeNull();
    expect(await eventsOf(tx, id), status).toEqual([
      { from: s.tech, to: null, actorId: s.actor },
    ]);
    // Assignment changes restart the retention period of the request.
    expect((await readRequest(tx, id)).updatedNow, status).toBe(true);
  }
  for (const status of CLOSED) {
    const id = s.mine.get(status)!;
    expect(await ownerOf(tx, id), status).toBe(s.tech);
    expect(await eventsOf(tx, id), status).toEqual([]);
    expect((await readRequest(tx, id)).updatedAsSeeded, status).toBe(true);
  }
  expect(await ownerOf(tx, s.theirs)).toBe(s.colleague);
  expect(await eventsOf(tx, s.theirs)).toEqual([]);
  expect(await ownerOf(tx, s.free)).toBeNull();
  expect(await eventsOf(tx, s.free)).toEqual([]);
}

describe("freeing a technician's jobs", () => {
  it("frees every open status and keeps done and cancelled when disabled", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      const tokens = [await login(tx, s.tech), await login(tx, s.tech)];
      const colleagueToken = await login(tx, s.colleague);

      expect(
        await setAccountDisabled({ id: s.tech, disabled: true }, s.actor, tx),
      ).toBe("saved");

      await expectOpenJobsFreed(tx, s);
      for (const token of tokens) {
        expect(await findValidSession(token, tx)).toBeNull();
      }
      expect(await findValidSession(colleagueToken, tx)).toMatchObject({
        accountId: s.colleague,
      });
    });
  });

  it.each(["collaborator", "admin"] as const)(
    "does the same when the technician becomes a %s",
    async (role) => {
      await withRollback(async (tx) => {
        const s = await scenario(tx);
        const token = await login(tx, s.tech);

        expect(
          await updateStaffAccount(
            { id: s.tech, displayName: "Thợ An", role },
            s.actor,
            tx,
          ),
        ).toBe("saved");

        await expectOpenJobsFreed(tx, s);
        expect(await findValidSession(token, tx)).toBeNull();
      });
    },
  );

  it("does not free anything for a rename that keeps the technician role", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      const token = await login(tx, s.tech);

      await updateStaffAccount(
        { id: s.tech, displayName: "Thợ An Mới", role: "technician" },
        s.actor,
        tx,
      );

      for (const id of s.mine.values())
        expect(await ownerOf(tx, id)).toBe(s.tech);
      expect(await findValidSession(token, tx)).not.toBeNull();
    });
  });

  it("frees nothing twice: disabling an already disabled technician is unchanged", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      await setAccountDisabled({ id: s.tech, disabled: true }, s.actor, tx);
      const again = await setAccountDisabled(
        { id: s.tech, disabled: true },
        s.actor,
        tx,
      );

      expect(again).toBe("unchanged");
      expect(await eventsOf(tx, s.mine.get("new")!)).toHaveLength(1);
    });
  });
});

describe("coming back", () => {
  it("restores neither the jobs nor the sessions when re-enabled", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      const token = await login(tx, s.tech);
      await setAccountDisabled({ id: s.tech, disabled: true }, s.actor, tx);

      await setAccountDisabled({ id: s.tech, disabled: false }, s.actor, tx);

      for (const status of OPEN_STATUSES) {
        expect(await ownerOf(tx, s.mine.get(status)!)).toBeNull();
        expect(await eventsOf(tx, s.mine.get(status)!)).toHaveLength(1);
      }
      expect(await findValidSession(token, tx)).toBeNull();
    });
  });

  it("can be given work again after re-enabling, as a fresh assignment", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      await setAccountDisabled({ id: s.tech, disabled: true }, s.actor, tx);
      const id = s.free;
      const ctx = { scope: { kind: "all" } as const, actorId: s.actor };

      expect(
        await assignRequest(
          { id, assigneeId: s.tech, version: SEEDED_VERSION },
          ctx,
          tx,
        ),
      ).toBe("invalid_assignee");
      await setAccountDisabled({ id: s.tech, disabled: false }, s.actor, tx);
      expect(
        await assignRequest(
          { id, assigneeId: s.tech, version: SEEDED_VERSION },
          ctx,
          tx,
        ),
      ).toBe("saved");
      expect(await ownerOf(tx, id)).toBe(s.tech);
    });
  });

  it("does not give old jobs back when a former technician is made a technician again", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      const as = (role: "collaborator" | "technician") =>
        updateStaffAccount(
          { id: s.tech, displayName: "Thợ An", role },
          s.actor,
          tx,
        );

      await as("collaborator");
      await as("technician");

      await expectOpenJobsFreed(tx, s);
      const open = [...OPEN_STATUSES].map((st) => s.mine.get(st)!);
      const rows = await tx
        .select({ id: repairRequests.id })
        .from(repairRequests)
        .where(inArray(repairRequests.id, open));
      expect(rows).toHaveLength(open.length);
    });
  });
});
