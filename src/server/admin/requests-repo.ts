import "server-only";
import { desc, eq, inArray, sql } from "drizzle-orm";
import {
  ADMIN_PAGE_SIZE,
  OPEN_STATUSES,
  type AdminStatusFilter,
} from "@/lib/admin";
import {
  REQUEST_STATUSES,
  type RequestStatus,
  type ServiceCategory,
  type Urgency,
} from "@/lib/booking";
import { getDb } from "@/server/db/client";
import { repairRequests, requestStatusEvents } from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import { guard } from "./guard";

// Rows hold personal data: every function goes through `guard`.

export interface RequestListItem {
  id: string;
  createdAt: Date;
  customerName: string;
  phone: string;
  address: string;
  serviceCategory: ServiceCategory;
  urgency: Urgency;
  preferredTime: string | null;
  status: RequestStatus;
}

export interface StatusEvent {
  fromStatus: RequestStatus | null;
  toStatus: RequestStatus;
  changedAt: Date;
}

export interface RequestDetail extends RequestListItem {
  description: string | null;
  adminNote: string | null;
  consentAt: Date;
  updatedAt: Date;
  /** `updatedAt` with microseconds, for the optimistic concurrency check. */
  version: string;
  /** Newest first. */
  events: StatusEvent[];
}

export type UpdateOutcome = "saved" | "unchanged" | "conflict" | "not_found";

const listColumns = {
  id: repairRequests.id,
  createdAt: repairRequests.createdAt,
  customerName: repairRequests.customerName,
  phone: repairRequests.phone,
  address: repairRequests.address,
  serviceCategory: repairRequests.serviceCategory,
  urgency: repairRequests.urgency,
  preferredTime: repairRequests.preferredTime,
  status: repairRequests.status,
};

// Text, because a JS Date drops the microseconds.
const versionColumn = sql<string>`to_char(${repairRequests.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function statusCondition(filter: AdminStatusFilter) {
  if (filter === "all") return undefined;
  if (filter === "open") {
    return inArray(repairRequests.status, [...OPEN_STATUSES]);
  }
  return eq(repairRequests.status, filter);
}

/** One page, newest first. Reads one extra row to know if there is a next one. */
export async function listRepairRequests(
  q: { filter: AdminStatusFilter; page: number },
  db: DbExecutor = getDb(),
): Promise<{ items: RequestListItem[]; hasNext: boolean }> {
  return guard("listRepairRequests", async () => {
    const rows = await db
      .select(listColumns)
      .from(repairRequests)
      .where(statusCondition(q.filter))
      .orderBy(desc(repairRequests.createdAt), desc(repairRequests.id))
      .limit(ADMIN_PAGE_SIZE + 1)
      .offset((q.page - 1) * ADMIN_PAGE_SIZE);
    return {
      items: rows.slice(0, ADMIN_PAGE_SIZE),
      hasNext: rows.length > ADMIN_PAGE_SIZE,
    };
  });
}

export async function countRequestsByStatus(
  db: DbExecutor = getDb(),
): Promise<Record<RequestStatus, number>> {
  return guard("countRequestsByStatus", async () => {
    const rows = await db
      .select({
        status: repairRequests.status,
        total: sql<number>`count(*)::int`,
      })
      .from(repairRequests)
      .groupBy(repairRequests.status);
    const counts = Object.fromEntries(
      REQUEST_STATUSES.map((status) => [status, 0]),
    ) as Record<RequestStatus, number>;
    for (const row of rows) counts[row.status] = row.total;
    return counts;
  });
}

/** `id` must already be a valid UUID (see `isRequestId`). */
export async function getRepairRequest(
  id: string,
  db: DbExecutor = getDb(),
): Promise<RequestDetail | null> {
  return guard("getRepairRequest", async () => {
    // Request before events: an update in between leaves `version` stale, so
    // saving from this page is then rejected as a conflict.
    const [row] = await db
      .select({
        ...listColumns,
        description: repairRequests.description,
        adminNote: repairRequests.adminNote,
        consentAt: repairRequests.consentAt,
        updatedAt: repairRequests.updatedAt,
        version: versionColumn,
      })
      .from(repairRequests)
      .where(eq(repairRequests.id, id));
    if (!row) return null;

    const events = await db
      .select({
        fromStatus: requestStatusEvents.fromStatus,
        toStatus: requestStatusEvents.toStatus,
        changedAt: requestStatusEvents.changedAt,
      })
      .from(requestStatusEvents)
      .where(eq(requestStatusEvents.requestId, id))
      .orderBy(
        desc(requestStatusEvents.changedAt),
        desc(requestStatusEvents.id),
      );
    return { ...row, events };
  });
}

/**
 * Saves status and note in one transaction, only if the row still has the
 * version the admin saw. Writes nothing when nothing differs, so `updated_at`
 * (the retention clock) does not move. A status change adds one history event.
 */
export async function updateRepairRequest(
  input: {
    id: string;
    status: RequestStatus;
    adminNote: string | null;
    version: string;
  },
  db: DbExecutor = getDb(),
): Promise<UpdateOutcome> {
  return guard("updateRepairRequest", () =>
    db.transaction(async (tx): Promise<UpdateOutcome> => {
      // The row lock keeps the version check valid until commit.
      const [current] = await tx
        .select({
          status: repairRequests.status,
          adminNote: repairRequests.adminNote,
          version: versionColumn,
        })
        .from(repairRequests)
        .where(eq(repairRequests.id, input.id))
        .for("update");
      if (!current) return "not_found";
      if (current.version !== input.version) return "conflict";

      const statusChanged = current.status !== input.status;
      if (!statusChanged && current.adminNote === input.adminNote) {
        return "unchanged";
      }

      await tx
        .update(repairRequests)
        .set({ status: input.status, adminNote: input.adminNote })
        .where(eq(repairRequests.id, input.id));
      if (statusChanged) {
        await tx.insert(requestStatusEvents).values({
          requestId: input.id,
          fromStatus: current.status,
          toStatus: input.status,
        });
      }
      return "saved";
    }),
  );
}
