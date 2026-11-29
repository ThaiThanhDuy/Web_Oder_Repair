import "server-only";
import { getDb } from "@/server/db/client";
import { repairRequests, requestStatusEvents } from "@/server/db/schema";
import type { BookingInput } from "./schema";

/** The pg or socket error code. Drizzle puts the driver error in `cause`. */
function driverErrorCode(error: unknown): string | undefined {
  const outer = error as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = outer?.cause?.code ?? outer?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Saves a request and its initial status event in one transaction. On failure
 * throws a new error that carries only `code`: Drizzle's message lists the
 * query parameters and pg's error fields can quote them (personal data).
 */
export async function insertRepairRequest(
  input: BookingInput,
  now: Date,
): Promise<{ id: string }> {
  try {
    return await getDb().transaction(async (tx) => {
      const [created] = await tx
        .insert(repairRequests)
        .values({
          customerName: input.customerName,
          phone: input.phone,
          address: input.address,
          serviceCategory: input.serviceCategory,
          urgency: input.urgency,
          preferredTime: input.preferredTime,
          description: input.description,
          consentAt: now,
        })
        .returning({ id: repairRequests.id });
      if (!created) throw new Error("booking: insert returned no row");

      await tx.insert(requestStatusEvents).values({
        requestId: created.id,
        fromStatus: null,
        toStatus: "new",
      });
      return { id: created.id };
    });
  } catch (error) {
    // No `cause` on purpose: the original error must not travel further.
    throw Object.assign(new Error("booking: insert failed"), {
      code: driverErrorCode(error),
    });
  }
}
