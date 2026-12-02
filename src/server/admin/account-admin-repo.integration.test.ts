import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/lib/staff";
import {
  adminSessions,
  repairRequests,
  requestAssignmentEvents,
  staffAccounts,
} from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import {
  resetAccountPassword,
  setAccountDisabled,
  updateStaffAccount,
} from "./account-admin-repo";
import {
  createRollbackRunner,
  seedRequest,
  seedStaff,
} from "./requests-repo.test-helpers";
import { createSessionRow } from "./sessions-repo";

// Real accounts may exist: every case rolls back and touches only rows it made.
const withRollback = createRollbackRunner();

const UNKNOWN = "00000000-0000-4000-8000-000000000000";

const admin = (tx: DbTx, name = "Quản trị") => seedStaff(tx, "admin", name);

async function account(tx: DbTx, id: string) {
  const [row] = await tx
    .select()
    .from(staffAccounts)
    .where(eq(staffAccounts.id, id));
  return row!;
}

async function sessionRows(tx: DbTx, id: string) {
  const rows = await tx
    .select({ tokenHash: adminSessions.tokenHash })
    .from(adminSessions)
    .where(eq(adminSessions.accountId, id));
  return rows.length;
}

async function withSession(tx: DbTx, id: string) {
  await createSessionRow(randomBytes(32).toString("hex"), id, tx);
}

async function job(tx: DbTx, assignedTo: string, status: "new" | "done") {
  return seedRequest(tx, { assignedTo, status });
}

const assignedOf = async (tx: DbTx, id: string) =>
  (
    await tx
      .select({ assignedTo: repairRequests.assignedTo })
      .from(repairRequests)
      .where(eq(repairRequests.id, id))
  )[0]!.assignedTo;

const eventsOf = (tx: DbTx, requestId: string) =>
  tx
    .select({
      from: requestAssignmentEvents.fromAccountId,
      to: requestAssignmentEvents.toAccountId,
      actorId: requestAssignmentEvents.actorId,
    })
    .from(requestAssignmentEvents)
    .where(eq(requestAssignmentEvents.requestId, requestId));

describe("actor and target checks (all functions)", () => {
  it("answers not_found when the actor is not an active admin, and changes nothing", async () => {
    await withRollback(async (tx) => {
      const target = await seedStaff(tx, "technician", "Thợ");
      const roles: StaffRole[] = ["collaborator", "technician"];
      const actors = [
        ...(await Promise.all(roles.map((r) => seedStaff(tx, r, "X")))),
        await seedStaff(tx, "admin", "Cũ", { disabledAt: new Date() }),
        UNKNOWN,
      ];
      for (const actor of actors) {
        expect(
          await updateStaffAccount(
            { id: target, displayName: "Đổi", role: "admin" },
            actor,
            tx,
          ),
        ).toBe("not_found");
        expect(
          await setAccountDisabled({ id: target, disabled: true }, actor, tx),
        ).toBe("not_found");
        expect(
          await resetAccountPassword(
            { id: target, passwordHash: "new" },
            actor,
            tx,
          ),
        ).toBe("not_found");
      }
      expect(await account(tx, target)).toMatchObject({
        displayName: "Thợ",
        role: "technician",
        disabledAt: null,
        passwordHash: "hash",
      });
    });
  });

  it("answers not_found for an unknown target", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      expect(
        await updateStaffAccount(
          { id: UNKNOWN, displayName: "A", role: "admin" },
          actor,
          tx,
        ),
      ).toBe("not_found");
      expect(
        await setAccountDisabled({ id: UNKNOWN, disabled: true }, actor, tx),
      ).toBe("not_found");
      expect(
        await resetAccountPassword(
          { id: UNKNOWN, passwordHash: "n" },
          actor,
          tx,
        ),
      ).toBe("not_found");
    });
  });
});

describe("updateStaffAccount", () => {
  it("changes the display name only: saved, sessions and jobs kept", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const tech = await seedStaff(tx, "technician", "An");
      const open = await job(tx, tech, "new");
      await withSession(tx, tech);

      const outcome = await updateStaffAccount(
        { id: tech, displayName: "An Mới", role: "technician" },
        actor,
        tx,
      );

      expect(outcome).toBe("saved");
      expect((await account(tx, tech)).displayName).toBe("An Mới");
      expect(await sessionRows(tx, tech)).toBe(1);
      expect(await assignedOf(tx, open)).toBe(tech);
    });
  });

  it("is unchanged when name and role are the same", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const lan = await seedStaff(tx, "collaborator", "Lan");
      await withSession(tx, lan);
      expect(
        await updateStaffAccount(
          { id: lan, displayName: "Lan", role: "collaborator" },
          actor,
          tx,
        ),
      ).toBe("unchanged");
      expect(await sessionRows(tx, lan)).toBe(1);
    });
  });

  it("lets an admin rename themselves but not change their own role", async () => {
    await withRollback(async (tx) => {
      const me = await admin(tx, "Tôi");
      expect(
        await updateStaffAccount(
          { id: me, displayName: "Tôi Mới", role: "admin" },
          me,
          tx,
        ),
      ).toBe("saved");
      expect((await account(tx, me)).displayName).toBe("Tôi Mới");

      expect(
        await updateStaffAccount(
          { id: me, displayName: "Tôi Mới", role: "collaborator" },
          me,
          tx,
        ),
      ).toBe("self");
      expect((await account(tx, me)).role).toBe("admin");
    });
  });

  it("revokes the target's sessions on a role change, not those of others", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const lan = await seedStaff(tx, "collaborator", "Lan");
      const other = await seedStaff(tx, "collaborator", "Mai");
      await withSession(tx, lan);
      await withSession(tx, lan);
      await withSession(tx, other);
      await withSession(tx, actor);

      expect(
        await updateStaffAccount(
          { id: lan, displayName: "Lan", role: "admin" },
          actor,
          tx,
        ),
      ).toBe("saved");

      expect((await account(tx, lan)).role).toBe("admin");
      expect(await sessionRows(tx, lan)).toBe(0);
      expect(await sessionRows(tx, other)).toBe(1);
      expect(await sessionRows(tx, actor)).toBe(1);
    });
  });

  it("un-assigns open jobs when a technician becomes another role, keeping done jobs", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const tech = await seedStaff(tx, "technician", "An");
      const open = await job(tx, tech, "new");
      const done = await job(tx, tech, "done");

      expect(
        await updateStaffAccount(
          { id: tech, displayName: "An", role: "collaborator" },
          actor,
          tx,
        ),
      ).toBe("saved");

      expect(await assignedOf(tx, open)).toBeNull();
      expect(await eventsOf(tx, open)).toEqual([
        { from: tech, to: null, actorId: actor },
      ]);
      expect(await assignedOf(tx, done)).toBe(tech);
      expect(await eventsOf(tx, done)).toEqual([]);
    });
  });
});

describe("setAccountDisabled", () => {
  it("disables: sets disabled_at, ends sessions, un-assigns open jobs with events", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const tech = await seedStaff(tx, "technician", "An");
      const a = await job(tx, tech, "new");
      const b = await job(tx, tech, "new");
      const done = await job(tx, tech, "done");
      await withSession(tx, tech);
      await withSession(tx, actor);

      expect(
        await setAccountDisabled({ id: tech, disabled: true }, actor, tx),
      ).toBe("saved");

      expect((await account(tx, tech)).disabledAt).toBeInstanceOf(Date);
      expect(await sessionRows(tx, tech)).toBe(0);
      expect(await sessionRows(tx, actor)).toBe(1);
      for (const id of [a, b]) {
        expect(await assignedOf(tx, id)).toBeNull();
        expect(await eventsOf(tx, id)).toEqual([
          { from: tech, to: null, actorId: actor },
        ]);
      }
      expect(await assignedOf(tx, done)).toBe(tech);
      expect(await eventsOf(tx, done)).toEqual([]);
    });
  });

  it("is unchanged when already in that state", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const active = await seedStaff(tx, "technician", "An");
      const gone = await seedStaff(tx, "technician", "Bình", {
        disabledAt: new Date(),
      });
      expect(
        await setAccountDisabled({ id: active, disabled: false }, actor, tx),
      ).toBe("unchanged");
      expect(
        await setAccountDisabled({ id: gone, disabled: true }, actor, tx),
      ).toBe("unchanged");
    });
  });

  it("enables again without restoring assignments", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const tech = await seedStaff(tx, "technician", "An");
      const open = await job(tx, tech, "new");
      await setAccountDisabled({ id: tech, disabled: true }, actor, tx);

      expect(
        await setAccountDisabled({ id: tech, disabled: false }, actor, tx),
      ).toBe("saved");

      expect((await account(tx, tech)).disabledAt).toBeNull();
      expect(await assignedOf(tx, open)).toBeNull();
      expect(await eventsOf(tx, open)).toHaveLength(1);
    });
  });

  it("refuses to disable or enable yourself", async () => {
    await withRollback(async (tx) => {
      const me = await admin(tx);
      expect(await setAccountDisabled({ id: me, disabled: true }, me, tx)).toBe(
        "self",
      );
      expect(
        await setAccountDisabled({ id: me, disabled: false }, me, tx),
      ).toBe("self");
      expect((await account(tx, me)).disabledAt).toBeNull();
    });
  });

  it("can disable another admin while the actor stays an active admin", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const other = await admin(tx, "Admin hai");
      expect(
        await setAccountDisabled({ id: other, disabled: true }, actor, tx),
      ).toBe("saved");
      expect((await account(tx, actor)).disabledAt).toBeNull();
    });
  });
});

describe("resetAccountPassword", () => {
  it("stores the hash, sets must-change and ends the target's sessions", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const lan = await seedStaff(tx, "collaborator", "Lan", {
        mustChangePassword: false,
      });
      const other = await seedStaff(tx, "collaborator", "Mai");
      await withSession(tx, lan);
      await withSession(tx, other);

      expect(
        await resetAccountPassword(
          { id: lan, passwordHash: "temp-hash" },
          actor,
          tx,
        ),
      ).toBe("saved");

      expect(await account(tx, lan)).toMatchObject({
        passwordHash: "temp-hash",
        mustChangePassword: true,
      });
      expect(await sessionRows(tx, lan)).toBe(0);
      expect(await sessionRows(tx, other)).toBe(1);
      expect((await account(tx, other)).passwordHash).toBe("hash");
    });
  });

  it("keeps a disabled target disabled", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const gone = await seedStaff(tx, "technician", "An", {
        disabledAt: new Date(),
      });
      expect(
        await resetAccountPassword({ id: gone, passwordHash: "t" }, actor, tx),
      ).toBe("saved");
      expect((await account(tx, gone)).disabledAt).toBeInstanceOf(Date);
    });
  });

  it("refuses to reset yourself", async () => {
    await withRollback(async (tx) => {
      const me = await admin(tx);
      await withSession(tx, me);
      expect(
        await resetAccountPassword({ id: me, passwordHash: "t" }, me, tx),
      ).toBe("self");
      expect((await account(tx, me)).passwordHash).toBe("hash");
      expect(await sessionRows(tx, me)).toBe(1);
    });
  });
});

describe("error handling", () => {
  it("surfaces only a fixed message and the code", async () => {
    await withRollback(async (tx) => {
      const actor = await admin(tx);
      const lan = await seedStaff(tx, "collaborator", "Lan");
      // A display name over the column length fails inside the transaction.
      const failure = await updateStaffAccount(
        { id: lan, displayName: "x".repeat(61), role: "collaborator" },
        actor,
        tx,
      ).catch((error: unknown) => error as Error & { code?: string });
      expect(failure).toBeInstanceOf(Error);
      expect((failure as Error).message).toBe(
        "admin: updateStaffAccount failed",
      );
      expect((failure as { code?: string }).code).toBe("22001");
    });
  });
});
