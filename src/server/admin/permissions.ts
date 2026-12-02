import "server-only";
import type { RequestStatus } from "@/lib/booking";
import { TECH_TRANSITIONS, type StaffRole } from "@/lib/staff";

// The one place that says what each role may do. Pure: callers pass the role
// read from the database on this request.
export type Permission =
  | "requests:read_all"
  | "requests:edit"
  | "requests:assign"
  | "jobs:progress"
  | "accounts:manage";

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  admin: [
    "requests:read_all",
    "requests:edit",
    "requests:assign",
    "accounts:manage",
  ],
  collaborator: ["requests:read_all", "requests:edit", "requests:assign"],
  technician: ["jobs:progress"],
};

export function can(role: StaffRole, p: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(p);
}

export type RequestScope =
  { kind: "all" } | { kind: "assigned"; accountId: string };

/** read_all -> all requests; otherwise only those assigned to the account. */
export function requestScope(s: {
  role: StaffRole;
  accountId: string;
}): RequestScope {
  return can(s.role, "requests:read_all")
    ? { kind: "all" }
    : { kind: "assigned", accountId: s.accountId };
}

export function canTechMove(from: RequestStatus, to: RequestStatus): boolean {
  return TECH_TRANSITIONS[from].includes(to);
}
