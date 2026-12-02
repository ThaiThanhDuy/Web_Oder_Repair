import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  requestAssignmentEvents,
  requestStatusEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import type { RequestScope } from "./permissions";
import {
  countRequestsByStatus,
  getJob,
  getRepairRequest,
  listRepairRequests,
} from "./requests-repo";
import {
  createRollbackRunner,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";

// Decision 2: a technician sees name, phone, address, service, urgency, time,
// description, status and creation time. Not the internal note, the history,
// who assigned, or the consent time. Checked on what the repository returns,
// i.e. before any component could hide a field.
const withRollback = createRollbackRunner();

const SECRET_NOTE = `ghi-chú-nội-bộ-${randomBytes(4).toString("hex")}`;
const ASSIGNER = `Người Giao ${randomBytes(4).toString("hex")}`;
const CONSENT = new Date("2002-03-04T05:06:07Z");

const JOB_KEYS = [
  "address",
  "createdAt",
  "customerName",
  "description",
  "id",
  "phone",
  "preferredTime",
  "serviceCategory",
  "status",
  "urgency",
  "version",
];
const LIST_KEYS = [
  "address",
  "assigneeName",
  "createdAt",
  "customerName",
  "id",
  "phone",
  "preferredTime",
  "serviceCategory",
  "status",
  "urgency",
];

async function scenario(tx: DbTx) {
  const assigner = await seedStaff(tx, "collaborator", ASSIGNER);
  const tech = await seedStaff(tx, "technician", "Thợ An");
  const rival = await seedStaff(tx, "technician", "Thợ Đối Thủ");
  const id = await seedRequest(tx, {
    status: "in_progress",
    assignedTo: tech,
    adminNote: SECRET_NOTE,
    description: "Chập điện",
    consentAt: CONSENT,
  });
  await tx.insert(requestAssignmentEvents).values({
    requestId: id,
    toAccountId: tech,
    actorId: assigner,
  });
  await tx.insert(requestStatusEvents).values({
    requestId: id,
    fromStatus: "new",
    toStatus: "in_progress",
    actorId: assigner,
  });
  // The rival's job must not show up in this technician's payloads at all.
  await seedRequest(tx, { assignedTo: rival, adminNote: SECRET_NOTE });
  const [account] = await tx
    .select({ username: staffAccounts.username })
    .from(staffAccounts)
    .where(eq(staffAccounts.id, assigner));
  const scope: RequestScope = { kind: "assigned", accountId: tech };
  return { id, tech, assigner, scope, assignerUsername: account!.username };
}

function expectNoInternals(
  payload: unknown,
  s: { assigner: string; assignerUsername: string },
) {
  const text = JSON.stringify(payload);
  expect(text).not.toContain(SECRET_NOTE);
  expect(text).not.toContain(ASSIGNER);
  expect(text).not.toContain(s.assigner);
  expect(text).not.toContain(s.assignerUsername);
  expect(text).not.toContain(CONSENT.toISOString());
  expect(text).not.toContain("Thợ Đối Thủ");
  expect(text).not.toMatch(
    /adminNote|consentAt|timeline|actor|assignee"|updatedAt/,
  );
}

describe("what a technician's queries return", () => {
  it("is a control: the office view of the same request does hold all of it", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);
      const detail = await getRepairRequest(s.id, { kind: "all" }, tx);
      const text = JSON.stringify(detail);

      expect(text).toContain(SECRET_NOTE);
      expect(text).toContain(ASSIGNER);
      expect(text).toContain(CONSENT.toISOString());
    });
  });

  it("gives a job with exactly the allowed fields", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);

      const job = await getJob(s.id, s.scope, tx);

      expect(Object.keys(job!).sort()).toEqual(JOB_KEYS);
      expect(job).toMatchObject({
        phone: "+84900000000",
        description: "Chập điện",
      });
      expectNoInternals(job, s);
    });
  });

  it("gives list rows with exactly the list fields, only this technician's name", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);

      const { items } = await listRepairRequests(
        { filter: "all", page: 1 },
        s.scope,
        tx,
      );

      expect(items.map((i) => i.id)).toEqual([s.id]);
      for (const item of items) {
        expect(Object.keys(item).sort()).toEqual(LIST_KEYS);
        expect(item.assigneeName).toBe("Thợ An");
      }
      expectNoInternals(items, s);
    });
  });

  it("counts are plain numbers", async () => {
    await withRollback(async (tx) => {
      const s = await scenario(tx);

      const counts = await countRequestsByStatus(s.scope, tx);

      expect(Object.values(counts).every((n) => typeof n === "number")).toBe(
        true,
      );
      expectNoInternals(counts, s);
    });
  });
});
