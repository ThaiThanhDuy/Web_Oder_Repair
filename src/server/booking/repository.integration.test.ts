import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/server/db/client";
import { repairRequests, requestStatusEvents } from "@/server/db/schema";
import { insertRepairRequest } from "./repository";
import type { BookingInput } from "./schema";

const columns = {
  customerName: "Integration Test (xoá được)",
  phone: "+84900000000",
  address: "1 Đường Kiểm Thử",
  serviceCategory: "plumbing",
  urgency: "scheduled",
  preferredTime: "Sáng mai",
  description: null,
} satisfies Omit<BookingInput, "consent">;
const input: BookingInput = { ...columns, consent: true };

// The database may hold real dev data: only ever touch the row created here.
let createdId: string | undefined;

function findRequests(id: string) {
  return getDb().select().from(repairRequests).where(eq(repairRequests.id, id));
}

function findEvents(requestId: string) {
  return getDb()
    .select()
    .from(requestStatusEvents)
    .where(eq(requestStatusEvents.requestId, requestId));
}

async function deleteCreatedRow(): Promise<void> {
  if (createdId === undefined) return;
  await getDb().delete(repairRequests).where(eq(repairRequests.id, createdId));
}

afterAll(async () => {
  try {
    await deleteCreatedRow();
  } finally {
    await closeDb();
  }
});

describe("insertRepairRequest", () => {
  it("saves the request with one null -> new status event", async () => {
    const now = new Date("2026-11-29T08:30:00.000Z");
    const { id } = await insertRepairRequest(input, now);
    createdId = id;

    expect(await findRequests(id)).toEqual([
      {
        ...columns,
        id,
        status: "new",
        adminNote: null,
        assignedTo: null,
        consentAt: now,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    ]);
    expect(await findEvents(id)).toEqual([
      {
        id: expect.any(String),
        requestId: id,
        fromStatus: null,
        toStatus: "new",
        actorId: null,
        changedAt: expect.any(Date),
      },
    ]);

    await deleteCreatedRow();
    expect(await findRequests(id)).toEqual([]);
    expect(await findEvents(id)).toEqual([]); // cascade
  });

  it("throws only the error code, without personal data", async () => {
    // One character over the column limit, so nothing is saved.
    const tooLong = { ...input, customerName: "Z".repeat(81) };
    const error: unknown = await insertRepairRequest(tooLong, new Date()).then(
      () => expect.fail("insert should have failed"),
      (reason: unknown) => reason,
    );

    expect(error).toMatchObject({
      message: "booking: insert failed",
      code: "22001",
    });
    expect(error).not.toHaveProperty("cause");
    const exposed = `${(error as Error).stack} ${JSON.stringify(error)}`;
    for (const value of [tooLong.customerName, input.phone, input.address]) {
      expect(exposed).not.toContain(value);
    }
  });
});
