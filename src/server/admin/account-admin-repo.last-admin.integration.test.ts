import { and, eq, inArray, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/lib/staff";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import {
  resetAccountPassword,
  setAccountDisabled,
  updateStaffAccount,
  type AccountOutcome,
} from "./account-admin-repo";
import { createRollbackRunner, seedStaff } from "./requests-repo.test-helpers";
import { createSessionRow } from "./sessions-repo";

// Decision 8: "The last active admin can never be removed."
//
// `last_admin` is defence in depth. The repository demands that the actor is an
// active admin inside the same transaction and refuses `self` first, so the
// actor itself always counts as "another" active admin: a call that would
// leave zero admins cannot even be built from the public API. These tests
// therefore prove the invariant instead of the outcome name: whatever sequence
// of calls two admins (or a former admin) make, one of them stays an active
// admin, and a removed admin has no power left. Real concurrency needs
// committed rows, which the rollback rule forbids; the "other order" cases play
// the result of the row lock (the loser re-reads the winner's committed state).
const withRollback = createRollbackRunner();

type Op = "demote" | "disable";
type Step = { actor: 0 | 1; target: 0 | 1; op: Op };
type Model = { admin: boolean; disabled: boolean }[];

const OPS: Step["op"][] = ["demote", "disable"];
const STEPS: Step[] = ([0, 1] as const).flatMap((actor) =>
  ([0, 1] as const).flatMap((target) =>
    OPS.map((op) => ({ actor, target, op })),
  ),
);

function call(step: Step, ids: string[], tx: DbTx): Promise<AccountOutcome> {
  const actor = ids[step.actor]!;
  const id = ids[step.target]!;
  return step.op === "demote"
    ? updateStaffAccount(
        { id, displayName: "Quản trị", role: "collaborator" },
        actor,
        tx,
      )
    : setAccountDisabled({ id, disabled: true }, actor, tx);
}

/** What the rules say, from the state before the call. Mutates the model. */
function expected(step: Step, model: Model): AccountOutcome {
  const actor = model[step.actor]!;
  const target = model[step.target]!;
  if (!actor.admin || actor.disabled) return "not_found";
  if (step.actor === step.target) return "self";
  if (step.op === "demote") {
    if (!target.admin) return "unchanged";
    target.admin = false;
    return "saved";
  }
  if (target.disabled) return "unchanged";
  target.disabled = true;
  return "saved";
}

const activeAdmins = async (tx: DbTx, ids: string[]) =>
  (
    await tx
      .select({ id: staffAccounts.id })
      .from(staffAccounts)
      .where(
        and(
          inArray(staffAccounts.id, ids),
          eq(staffAccounts.role, "admin"),
          isNull(staffAccounts.disabledAt),
        ),
      )
  ).length;

const reset = (tx: DbTx, ids: string[]) =>
  tx
    .update(staffAccounts)
    .set({ role: "admin", disabledAt: null, displayName: "Quản trị" })
    .where(inArray(staffAccounts.id, ids));

describe("the last active admin", () => {
  it("survives every sequence of three demote/disable calls by two admins", async () => {
    await withRollback(async (tx) => {
      const ids = [
        await seedStaff(tx, "admin", "Quản trị"),
        await seedStaff(tx, "admin", "Quản trị"),
      ];
      let outcomes = 0;

      for (const a of STEPS) {
        for (const b of STEPS) {
          for (const c of STEPS) {
            await reset(tx, ids);
            const model: Model = [
              { admin: true, disabled: false },
              { admin: true, disabled: false },
            ];
            for (const step of [a, b, c]) {
              const want = expected(step, model);
              const got = await call(step, ids, tx);
              outcomes += 1;
              expect(got, JSON.stringify([a, b, c])).toBe(want);
              expect(await activeAdmins(tx, ids)).toBeGreaterThanOrEqual(1);
            }
          }
        }
      }
      expect(outcomes).toBe(8 ** 3 * 3);
    });
  }, 60_000);

  it.each(["demote", "disable"] as const)(
    "gives the loser of a %s race not_found, and keeps the winner as admin",
    async (op) => {
      await withRollback(async (tx) => {
        const ids = [
          await seedStaff(tx, "admin", "Quản trị"),
          await seedStaff(tx, "admin", "Quản trị"),
        ];
        // Whichever commits first wins; the other sees the winner's state.
        for (const [first, second] of [
          [0, 1],
          [1, 0],
        ] as const) {
          await reset(tx, ids);
          const won = await call({ actor: first, target: second, op }, ids, tx);
          const lost = await call(
            { actor: second, target: first, op },
            ids,
            tx,
          );

          expect(won).toBe("saved");
          expect(lost).toBe("not_found");
          expect(await activeAdmins(tx, ids)).toBe(1);
          const [winner] = await tx
            .select({
              role: staffAccounts.role,
              disabledAt: staffAccounts.disabledAt,
            })
            .from(staffAccounts)
            .where(eq(staffAccounts.id, ids[first]!));
          expect(winner).toEqual({ role: "admin", disabledAt: null });
        }
      });
    },
  );

  it("cannot be removed by an account that is not an active admin", async () => {
    await withRollback(async (tx) => {
      const sole = await seedStaff(tx, "admin", "Quản trị");
      const roles: StaffRole[] = ["collaborator", "technician"];
      const actors = [
        ...(await Promise.all(roles.map((r) => seedStaff(tx, r, "Khác")))),
        await seedStaff(tx, "admin", "Đã khóa", { disabledAt: new Date() }),
      ];
      await createSessionRow("a".repeat(64), sole, tx);

      for (const actor of actors) {
        expect(
          await updateStaffAccount(
            { id: sole, displayName: "Quản trị", role: "technician" },
            actor,
            tx,
          ),
        ).toBe("not_found");
        expect(
          await setAccountDisabled({ id: sole, disabled: true }, actor, tx),
        ).toBe("not_found");
        expect(
          await resetAccountPassword(
            { id: sole, passwordHash: "x" },
            actor,
            tx,
          ),
        ).toBe("not_found");
      }

      const [row] = await tx
        .select()
        .from(staffAccounts)
        .where(eq(staffAccounts.id, sole));
      expect(row).toMatchObject({
        role: "admin",
        disabledAt: null,
        passwordHash: "hash",
      });
      const sessions = await tx
        .select({ id: adminSessions.accountId })
        .from(adminSessions)
        .where(eq(adminSessions.accountId, sole));
      expect(sessions).toHaveLength(1);
    });
  });

  it("is not removed by itself either: self comes first, nothing changes", async () => {
    await withRollback(async (tx) => {
      const sole = await seedStaff(tx, "admin", "Quản trị");
      expect(
        await updateStaffAccount(
          { id: sole, displayName: "Quản trị", role: "collaborator" },
          sole,
          tx,
        ),
      ).toBe("self");
      expect(
        await setAccountDisabled({ id: sole, disabled: true }, sole, tx),
      ).toBe("self");
      expect(
        await resetAccountPassword({ id: sole, passwordHash: "x" }, sole, tx),
      ).toBe("self");
      expect(await activeAdmins(tx, [sole])).toBe(1);
    });
  });

  it("lets a re-enabled or re-promoted admin act again", async () => {
    await withRollback(async (tx) => {
      const [a, b] = [
        await seedStaff(tx, "admin", "Quản trị"),
        await seedStaff(tx, "admin", "Quản trị"),
      ] as [string, string];
      await setAccountDisabled({ id: b, disabled: true }, a, tx);
      expect(await setAccountDisabled({ id: a, disabled: true }, b, tx)).toBe(
        "not_found",
      );

      // Only an active admin can bring the other back.
      expect(await setAccountDisabled({ id: b, disabled: false }, a, tx)).toBe(
        "saved",
      );
      expect(await setAccountDisabled({ id: a, disabled: true }, b, tx)).toBe(
        "saved",
      );
      expect(await activeAdmins(tx, [a, b])).toBe(1);
    });
  });
});
