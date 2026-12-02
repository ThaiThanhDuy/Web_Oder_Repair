import "server-only";
import { and, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import { OPEN_STATUSES } from "@/lib/admin";
import { TECH_CLOSED_VISIBLE_DAYS } from "@/lib/staff";
import { repairRequests, requestStatusEvents } from "@/server/db/schema";
import type { RequestScope } from "./permissions";

/**
 * The rows a scope may see, as a condition on `repair_requests`.
 * `all` -> no condition. `assigned` -> assigned to the account and either open
 * or moved into its current (closed) status within the visibility window.
 */
export function scopeWhere(scope: RequestScope): SQL | undefined {
  if (scope.kind === "all") return undefined;
  return and(
    eq(repairRequests.assignedTo, scope.accountId),
    or(
      inArray(repairRequests.status, [...OPEN_STATUSES]),
      exists(sql`(
        select 1 from ${requestStatusEvents}
        where ${requestStatusEvents.requestId} = ${repairRequests.id}
          and ${requestStatusEvents.toStatus} = ${repairRequests.status}
          and ${requestStatusEvents.changedAt} >
            now() - make_interval(days => ${TECH_CLOSED_VISIBLE_DAYS})
      )`),
    ),
  );
}
