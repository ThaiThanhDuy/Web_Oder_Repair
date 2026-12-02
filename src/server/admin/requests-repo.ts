import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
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
import {
  repairRequests,
  requestAssignmentEvents,
  requestStatusEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbExecutor } from "@/server/db/types";
import { guard } from "./guard";
import type { RequestScope } from "./permissions";
import { scopeWhere } from "./request-scope";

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
  assigneeName: string | null;
}

export type TimelineEvent =
  | {
      kind: "status";
      fromStatus: RequestStatus | null;
      toStatus: RequestStatus;
      actorName: string | null;
      at: Date;
    }
  | {
      kind: "assignment";
      fromName: string | null;
      toName: string | null;
      actorName: string | null;
      at: Date;
    };

export interface RequestDetail extends RequestListItem {
  description: string | null;
  adminNote: string | null;
  consentAt: Date;
  updatedAt: Date;
  /** `updatedAt` with microseconds, for the optimistic concurrency check. */
  version: string;
  assignee: { id: string; displayName: string; disabled: boolean } | null;
  /** Newest first: time, then status before assignment, then id. */
  timeline: TimelineEvent[];
}

/** What a technician sees of an assigned request: no note, history or consent. */
export interface JobDetail {
  id: string;
  createdAt: Date;
  customerName: string;
  phone: string;
  address: string;
  serviceCategory: ServiceCategory;
  urgency: Urgency;
  preferredTime: string | null;
  status: RequestStatus;
  description: string | null;
  version: string;
}

export type UpdateOutcome = "saved" | "unchanged" | "conflict" | "not_found";

const baseColumns = {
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

const listColumns = {
  ...baseColumns,
  assigneeName: staffAccounts.displayName,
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
  scope: RequestScope,
  db: DbExecutor = getDb(),
): Promise<{ items: RequestListItem[]; hasNext: boolean }> {
  return guard("listRepairRequests", async () => {
    const rows = await db
      .select(listColumns)
      .from(repairRequests)
      .leftJoin(staffAccounts, eq(staffAccounts.id, repairRequests.assignedTo))
      .where(and(statusCondition(q.filter), scopeWhere(scope)))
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
  scope: RequestScope,
  db: DbExecutor = getDb(),
): Promise<Record<RequestStatus, number>> {
  return guard("countRequestsByStatus", async () => {
    const rows = await db
      .select({
        status: repairRequests.status,
        total: sql<number>`count(*)::int`,
      })
      .from(repairRequests)
      .where(scopeWhere(scope))
      .groupBy(repairRequests.status);
    const counts = Object.fromEntries(
      REQUEST_STATUSES.map((status) => [status, 0]),
    ) as Record<RequestStatus, number>;
    for (const row of rows) counts[row.status] = row.total;
    return counts;
  });
}

type SortableEvent = { event: TimelineEvent; micros: bigint; id: string };

// Microseconds, because a JS Date drops them and two events may share a ms.
const microsOf = (column: Parameters<typeof sql>[1]) =>
  sql<string>`(extract(epoch from ${column}) * 1000000)::bigint::text`;

async function readTimeline(
  db: DbExecutor,
  requestId: string,
): Promise<TimelineEvent[]> {
  const actor = alias(staffAccounts, "actor");
  const from = alias(staffAccounts, "from_account");
  const to = alias(staffAccounts, "to_account");

  const statusRows = await db
    .select({
      id: requestStatusEvents.id,
      fromStatus: requestStatusEvents.fromStatus,
      toStatus: requestStatusEvents.toStatus,
      actorName: actor.displayName,
      at: requestStatusEvents.changedAt,
      micros: microsOf(requestStatusEvents.changedAt),
    })
    .from(requestStatusEvents)
    .leftJoin(actor, eq(actor.id, requestStatusEvents.actorId))
    .where(eq(requestStatusEvents.requestId, requestId));
  const assignmentRows = await db
    .select({
      id: requestAssignmentEvents.id,
      fromName: from.displayName,
      toName: to.displayName,
      actorName: actor.displayName,
      at: requestAssignmentEvents.changedAt,
      micros: microsOf(requestAssignmentEvents.changedAt),
    })
    .from(requestAssignmentEvents)
    .leftJoin(from, eq(from.id, requestAssignmentEvents.fromAccountId))
    .leftJoin(to, eq(to.id, requestAssignmentEvents.toAccountId))
    .leftJoin(actor, eq(actor.id, requestAssignmentEvents.actorId))
    .where(eq(requestAssignmentEvents.requestId, requestId));

  const all: SortableEvent[] = [
    ...statusRows.map(({ id, micros, ...rest }) => ({
      id,
      micros: BigInt(micros),
      event: { kind: "status" as const, ...rest },
    })),
    ...assignmentRows.map(({ id, micros, ...rest }) => ({
      id,
      micros: BigInt(micros),
      event: { kind: "assignment" as const, ...rest },
    })),
  ];
  all.sort((a, b) => {
    if (a.micros !== b.micros) return a.micros > b.micros ? -1 : 1;
    if (a.event.kind !== b.event.kind)
      return a.event.kind === "status" ? -1 : 1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  return all.map((entry) => entry.event);
}

/**
 * `id` must already be a valid UUID (see `isRequestId`). Full detail is for
 * scope `all` only: any other scope gets null without a query.
 */
export async function getRepairRequest(
  id: string,
  scope: RequestScope,
  db: DbExecutor = getDb(),
): Promise<RequestDetail | null> {
  if (scope.kind !== "all") return null;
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
        assigneeId: staffAccounts.id,
        assigneeDisabledAt: staffAccounts.disabledAt,
      })
      .from(repairRequests)
      .leftJoin(staffAccounts, eq(staffAccounts.id, repairRequests.assignedTo))
      .where(eq(repairRequests.id, id));
    if (!row) return null;

    const { assigneeId, assigneeDisabledAt, ...rest } = row;
    const timeline = await readTimeline(db, id);
    return {
      ...rest,
      assignee:
        assigneeId && rest.assigneeName !== null
          ? {
              id: assigneeId,
              displayName: rest.assigneeName,
              disabled: assigneeDisabledAt !== null,
            }
          : null,
      timeline,
    };
  });
}

/**
 * A technician's view of one job: null when it is not assigned to them or is
 * outside the visibility window (same answer as an unknown id). Scope `all`
 * gets null without a query.
 */
export async function getJob(
  id: string,
  scope: RequestScope,
  db: DbExecutor = getDb(),
): Promise<JobDetail | null> {
  if (scope.kind !== "assigned") return null;
  return guard("getJob", async () => {
    const [row] = await db
      .select({
        ...baseColumns,
        description: repairRequests.description,
        version: versionColumn,
      })
      .from(repairRequests)
      .where(and(eq(repairRequests.id, id), scopeWhere(scope)));
    return row ?? null;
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
