import { describe, expect, it } from "vitest";
import { REQUEST_STATUSES } from "@/lib/booking";
import { STAFF_ROLES, TECH_TRANSITIONS, type StaffRole } from "@/lib/staff";
import {
  ROLE_PERMISSIONS,
  can,
  canTechMove,
  requestScope,
  type Permission,
} from "./permissions";

const PERMISSIONS: Permission[] = [
  "requests:read_all",
  "requests:edit",
  "requests:assign",
  "jobs:progress",
  "accounts:manage",
];

const EXPECTED: Record<StaffRole, Permission[]> = {
  admin: [
    "requests:read_all",
    "requests:edit",
    "requests:assign",
    "accounts:manage",
  ],
  collaborator: ["requests:read_all", "requests:edit", "requests:assign"],
  technician: ["jobs:progress"],
};

describe("can: role x permission matrix", () => {
  const cases = STAFF_ROLES.flatMap((role) =>
    PERMISSIONS.map((p) => [role, p, EXPECTED[role].includes(p)] as const),
  );
  it.each(cases)("%s / %s -> %s", (role, p, allowed) => {
    expect(can(role, p)).toBe(allowed);
  });

  it("covers every role and has no unknown permission", () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual(
      [...STAFF_ROLES].sort(),
    );
    for (const role of STAFF_ROLES) {
      for (const p of ROLE_PERMISSIONS[role]) expect(PERMISSIONS).toContain(p);
    }
  });
});

describe("requestScope", () => {
  it("is all for admin and collaborator", () => {
    expect(requestScope({ role: "admin", accountId: "a1" })).toEqual({
      kind: "all",
    });
    expect(requestScope({ role: "collaborator", accountId: "c1" })).toEqual({
      kind: "all",
    });
  });

  it("is the technician's own account for a technician", () => {
    expect(requestScope({ role: "technician", accountId: "t1" })).toEqual({
      kind: "assigned",
      accountId: "t1",
    });
  });
});

describe("canTechMove: all 36 status pairs", () => {
  const ALLOWED = new Set([
    "new>in_progress",
    "contacted>in_progress",
    "scheduled>in_progress",
    "in_progress>done",
    "done>in_progress",
  ]);
  const pairs = REQUEST_STATUSES.flatMap((from) =>
    REQUEST_STATUSES.map(
      (to) => [from, to, ALLOWED.has(`${from}>${to}`)] as const,
    ),
  );

  it("has 36 pairs", () => {
    expect(pairs).toHaveLength(36);
  });

  it.each(pairs)("%s -> %s is %s", (from, to, allowed) => {
    expect(canTechMove(from, to)).toBe(allowed);
  });

  it("never lets a technician cancel or leave cancelled", () => {
    expect(TECH_TRANSITIONS.cancelled).toEqual([]);
    for (const from of REQUEST_STATUSES)
      expect(canTechMove(from, "cancelled")).toBe(false);
  });
});
