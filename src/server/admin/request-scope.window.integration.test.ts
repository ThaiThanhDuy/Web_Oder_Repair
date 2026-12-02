import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import { TECH_CLOSED_VISIBLE_DAYS } from "@/lib/staff";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import type { RequestScope } from "./permissions";
import {
  countRequestsByStatus,
  getJob,
  listRepairRequests,
} from "./requests-repo";
import {
  createRollbackRunner,
  future,
  readRequest,
  SEEDED_VERSION,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { updateJobProgress } from "./requests-write-repo";

// Decision 3: a done or cancelled job stays visible to its technician while its
// closing event is newer than `now() - 3 days`, strictly. `now()` is fixed for
// the whole transaction, so the edges are exact. Seeds are year-2999 requests.
const withRollback = createRollbackRunner();

const EDGE = sql`(now() - make_interval(days => ${TECH_CLOSED_VISIBLE_DAYS}))`;

// Offsets from the edge: positive = newer than the edge = still visible.
const OFFSETS = [
  ["1 microsecond newer than the edge", "1 microsecond", true],
  ["1 second newer", "1 second", true],
  ["exactly on the edge", "0 seconds", false],
  ["1 microsecond older", "-1 microsecond", false],
  ["1 second older", "-1 second", false],
  ["just closed (now)", `${TECH_CLOSED_VISIBLE_DAYS} days`, true],
  ["a closing time in the future (clock skew)", "4 days", true],
  ["a week old", "-4 days", false],
] as const;

async function closeAt(
  tx: DbTx,
  id: string,
  status: RequestStatus,
  shift: string,
) {
  await tx.insert(requestStatusEvents).values({
    requestId: id,
    fromStatus: "in_progress",
    toStatus: status,
    changedAt: sql`${EDGE} + ${shift}::interval`,
  });
}

async function scenario(tx: DbTx) {
  const tech = await seedStaff(tx, "technician", "Thợ An");
  const cases: {
    id: string;
    status: RequestStatus;
    label: string;
    visible: boolean;
  }[] = [];
  let second = 1;
  for (const status of ["done", "cancelled"] as const) {
    for (const [label, shift, visible] of OFFSETS) {
      const id = await seedRequest(tx, {
        status,
        assignedTo: tech,
        createdAt: future(second++),
      });
      await closeAt(tx, id, status, shift);
      cases.push({ id, status, label: `${status}, ${label}`, visible });
    }
  }
  return {
    tech,
    scope: { kind: "assigned", accountId: tech } as RequestScope,
    cases,
  };
}

describe("the 3-day window for closed jobs", () => {
  it("lists and counts exactly the jobs newer than the edge", async () => {
    await withRollback(async (tx) => {
      const { scope, cases } = await scenario(tx);

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        scope,
        tx,
      );
      const shown = new Set(items.map((item) => item.id));
      for (const c of cases) expect(shown.has(c.id), c.label).toBe(c.visible);

      const counts = await countRequestsByStatus(scope, tx);
      for (const status of ["done", "cancelled"] as const) {
        const want = cases.filter(
          (c) => c.status === status && c.visible,
        ).length;
        expect(counts[status], status).toBe(want);
      }
    });
  });

  it("opens the detail of exactly those jobs", async () => {
    await withRollback(async (tx) => {
      const { scope, cases } = await scenario(tx);
      for (const c of cases) {
        const job = await getJob(c.id, scope, tx);
        expect(job === null, c.label).toBe(!c.visible);
      }
    });
  });

  it("lets the technician act on a visible closed job and answers not_found beyond the edge", async () => {
    await withRollback(async (tx) => {
      const { tech, scope, cases } = await scenario(tx);
      for (const c of cases) {
        const before = await readRequest(tx, c.id);
        const outcome = await updateJobProgress(
          { id: c.id, toStatus: "in_progress", version: SEEDED_VERSION },
          { scope: { kind: "assigned", accountId: tech }, actorId: tech },
          tx,
        );
        // done -> in_progress is the undo; cancelled has no move at all.
        const want = !c.visible
          ? "not_found"
          : c.status === "done"
            ? "saved"
            : "not_allowed";
        expect(outcome, c.label).toBe(want);
        if (want !== "saved")
          expect(await readRequest(tx, c.id), c.label).toEqual(before);
      }
      // A reopened job is open: visible again, whatever its old closing time.
      const reopened = cases.filter((c) => c.status === "done" && c.visible);
      for (const c of reopened)
        expect((await getJob(c.id, scope, tx))?.status).toBe("in_progress");
    });
  });

  it("does not let the office scope's view depend on the window", async () => {
    await withRollback(async (tx) => {
      const { cases } = await scenario(tx);
      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        { kind: "all" },
        tx,
      );
      const shown = new Set(items.map((item) => item.id));
      // Year-2999 seeds are newest, so all 16 are on page 1 (20 per page).
      for (const c of cases) expect(shown.has(c.id), c.label).toBe(true);
    });
  });

  it("uses the closing event of the same request, not a neighbour's", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ An");
      const stale = await seedRequest(tx, {
        status: "done",
        assignedTo: tech,
        createdAt: future(1),
      });
      const fresh = await seedRequest(tx, {
        status: "done",
        assignedTo: tech,
        createdAt: future(2),
      });
      await closeAt(tx, stale, "done", "-1 day");
      await closeAt(tx, fresh, "done", "1 day");
      const scope: RequestScope = { kind: "assigned", accountId: tech };

      expect(await getJob(stale, scope, tx)).toBeNull();
      expect((await getJob(fresh, scope, tx))?.id).toBe(fresh);
    });
  });

  it("follows the status the job has now, not an earlier closing", async () => {
    await withRollback(async (tx) => {
      const tech = await seedStaff(tx, "technician", "Thợ An");
      // Done a day ago (fresh), then cancelled a day before the edge (stale).
      // Only the event into the CURRENT status can open the window.
      const id = await seedRequest(tx, {
        status: "cancelled",
        assignedTo: tech,
      });
      await closeAt(tx, id, "done", "1 day");
      await closeAt(tx, id, "cancelled", "-1 day");

      expect(
        await getJob(id, { kind: "assigned", accountId: tech }, tx),
      ).toBeNull();
    });
  });
});
