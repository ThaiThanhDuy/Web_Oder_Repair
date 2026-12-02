import "server-only";
import { sql } from "drizzle-orm";
import { repairRequests } from "@/server/db/schema";

/**
 * `updated_at` as text with microseconds, for the optimistic concurrency check
 * (a JS Date drops the microseconds).
 */
export const versionColumn = sql<string>`to_char(${repairRequests.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
