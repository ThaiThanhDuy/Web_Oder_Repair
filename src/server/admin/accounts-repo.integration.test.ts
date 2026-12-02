import { randomBytes } from "node:crypto";
import { eq, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StaffRole } from "@/lib/staff";
import * as schema from "@/server/db/schema";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import {
  changeOwnPassword,
  createStaffAccount,
  findLoginAccount,
  getActivePasswordHash,
  getStaffAccount,
  listActiveTechnicians,
  listStaffAccounts,
} from "./accounts-repo";
import { createSessionRow } from "./sessions-repo";

// The database may hold real accounts: every case runs in a transaction that is
// always rolled back, passes only `tx` to the repository, and asserts only on
// rows it created (usernames t-<8 hex>).
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const db = drizzle(client, { schema });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function withRollback(run: (tx: DbTx) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await run(tx);
      tx.rollback();
    }),
  ).rejects.toThrow(TransactionRollbackError);
}

const newName = () => `t-${randomBytes(4).toString("hex")}`;

async function create(
  tx: DbTx,
  role: StaffRole,
  displayName: string,
  passwordHash = "hash",
) {
  const username = newName();
  const result = await createStaffAccount(
    { username, displayName, role, passwordHash },
    tx,
  );
  if (!result.ok) throw new Error("unexpected username_taken");
  return { id: result.id, username };
}

async function disable(tx: DbTx, id: string) {
  await tx
    .update(staffAccounts)
    .set({ disabledAt: new Date() })
    .where(eq(staffAccounts.id, id));
}

describe("createStaffAccount", () => {
  it("creates an active account that must change its password", async () => {
    await withRollback(async (tx) => {
      const { id, username } = await create(tx, "collaborator", "Lan");
      const account = await getStaffAccount(id, tx);
      expect(account).toMatchObject({
        id,
        username,
        displayName: "Lan",
        role: "collaborator",
        mustChangePassword: true,
        disabled: false,
      });
      expect(account?.createdAt).toBeInstanceOf(Date);
    });
  });

  it("reports username_taken for a duplicate and keeps the transaction usable", async () => {
    await withRollback(async (tx) => {
      const { id, username } = await create(tx, "technician", "An");
      const again = await createStaffAccount(
        {
          username,
          displayName: "Other",
          role: "admin",
          passwordHash: "h2",
        },
        tx,
      );
      expect(again).toEqual({ ok: false, reason: "username_taken" });
      // Still usable, and the original row is untouched.
      expect((await getStaffAccount(id, tx))?.displayName).toBe("An");
    });
  });

  it("surfaces only the code of other database errors", async () => {
    await withRollback(async (tx) => {
      const failure = await createStaffAccount(
        {
          username: "Bad Name",
          displayName: "X",
          role: "admin",
          passwordHash: "h",
        },
        tx,
      ).catch((error: unknown) => error as Error & { code?: string });
      expect(failure).toBeInstanceOf(Error);
      expect((failure as Error).message).toBe(
        "admin: createStaffAccount failed",
      );
      expect((failure as { code?: string }).code).toBe("23514");
    });
  });
});

describe("findLoginAccount", () => {
  it("returns the hash and the disabled flag", async () => {
    await withRollback(async (tx) => {
      const { id, username } = await create(tx, "admin", "Boss", "stored-hash");
      expect(await findLoginAccount(username, tx)).toEqual({
        id,
        passwordHash: "stored-hash",
        disabled: false,
      });
      await disable(tx, id);
      expect(await findLoginAccount(username, tx)).toEqual({
        id,
        passwordHash: "stored-hash",
        disabled: true,
      });
    });
  });

  it("returns null for an unknown username", async () => {
    await withRollback(async (tx) => {
      expect(await findLoginAccount(newName(), tx)).toBeNull();
    });
  });
});

describe("getActivePasswordHash", () => {
  it("returns the hash for an active account, null when disabled or unknown", async () => {
    await withRollback(async (tx) => {
      const { id } = await create(tx, "technician", "An", "the-hash");
      expect(await getActivePasswordHash(id, tx)).toBe("the-hash");
      await disable(tx, id);
      expect(await getActivePasswordHash(id, tx)).toBeNull();
      expect(
        await getActivePasswordHash("00000000-0000-4000-8000-000000000000", tx),
      ).toBeNull();
    });
  });
});

describe("getStaffAccount", () => {
  it("shows a disabled account as disabled and returns null for an unknown id", async () => {
    await withRollback(async (tx) => {
      const { id } = await create(tx, "technician", "An");
      await disable(tx, id);
      expect((await getStaffAccount(id, tx))?.disabled).toBe(true);
      expect(
        await getStaffAccount("00000000-0000-4000-8000-000000000000", tx),
      ).toBeNull();
    });
  });
});

describe("listStaffAccounts", () => {
  it("orders active first, then role, display name, id", async () => {
    await withRollback(async (tx) => {
      const tech = await create(tx, "technician", "Binh");
      const techA = await create(tx, "technician", "An");
      const collab = await create(tx, "collaborator", "Zed");
      const admin = await create(tx, "admin", "Yen");
      const oldAdmin = await create(tx, "admin", "Aaa");
      await disable(tx, oldAdmin.id);

      const mine = new Set(
        [tech, techA, collab, admin, oldAdmin].map((a) => a.id),
      );
      const order = (await listStaffAccounts(tx))
        .filter((a) => mine.has(a.id))
        .map((a) => a.id);
      expect(order).toEqual([
        admin.id,
        collab.id,
        techA.id,
        tech.id,
        oldAdmin.id,
      ]);
    });
  });
});

describe("listActiveTechnicians", () => {
  it("excludes disabled accounts and other roles, ordered by display name", async () => {
    await withRollback(async (tx) => {
      const binh = await create(tx, "technician", "Binh");
      const an = await create(tx, "technician", "An");
      const gone = await create(tx, "technician", "Cuong");
      await disable(tx, gone.id);
      const collab = await create(tx, "collaborator", "Dung");
      const admin = await create(tx, "admin", "Em");

      const mine = new Set([binh, an, gone, collab, admin].map((a) => a.id));
      const list = (await listActiveTechnicians(tx)).filter((t) =>
        mine.has(t.id),
      );
      expect(list).toEqual([
        { id: an.id, displayName: "An" },
        { id: binh.id, displayName: "Binh" },
      ]);
    });
  });
});

describe("changeOwnPassword", () => {
  const hashOf = (tx: DbTx, id: string) =>
    tx
      .select({
        passwordHash: staffAccounts.passwordHash,
        mustChange: staffAccounts.mustChangePassword,
      })
      .from(staffAccounts)
      .where(eq(staffAccounts.id, id))
      .then((rows) => rows[0]);
  const sessionsOf = (tx: DbTx, id: string) =>
    tx
      .select({ tokenHash: adminSessions.tokenHash })
      .from(adminSessions)
      .where(eq(adminSessions.accountId, id))
      .then((rows) => rows.map((r) => r.tokenHash).sort());
  const token = () => randomBytes(32).toString("hex");

  it("stores the hash, clears must-change and rotates every session", async () => {
    await withRollback(async (tx) => {
      const me = await create(tx, "collaborator", "Lan", "old-hash");
      const other = await create(tx, "technician", "Binh");
      const [phone, laptop, theirs] = [token(), token(), token()];
      await createSessionRow(phone, me.id, tx);
      await createSessionRow(laptop, me.id, tx);
      await createSessionRow(theirs, other.id, tx);
      expect((await hashOf(tx, me.id))?.mustChange).toBe(true);

      const fresh = token();
      const changed = await changeOwnPassword(
        { accountId: me.id, passwordHash: "new-hash", newTokenHash: fresh },
        tx,
      );

      expect(changed).toBe(true);
      expect(await hashOf(tx, me.id)).toEqual({
        passwordHash: "new-hash",
        mustChange: false,
      });
      expect(await sessionsOf(tx, me.id)).toEqual([fresh]);
      // Another account is untouched.
      expect(await sessionsOf(tx, other.id)).toEqual([theirs]);
      expect((await hashOf(tx, other.id))?.passwordHash).toBe("hash");
    });
  });

  it("changes nothing for a disabled or unknown account", async () => {
    await withRollback(async (tx) => {
      const gone = await create(tx, "technician", "Cuong", "old-hash");
      const old = token();
      await createSessionRow(old, gone.id, tx);
      await disable(tx, gone.id);

      const fresh = token();
      expect(
        await changeOwnPassword(
          { accountId: gone.id, passwordHash: "new", newTokenHash: fresh },
          tx,
        ),
      ).toBe(false);
      expect(
        await changeOwnPassword(
          {
            accountId: "00000000-0000-4000-8000-000000000000",
            passwordHash: "new",
            newTokenHash: token(),
          },
          tx,
        ),
      ).toBe(false);

      expect(await hashOf(tx, gone.id)).toEqual({
        passwordHash: "old-hash",
        mustChange: true,
      });
      expect(await sessionsOf(tx, gone.id)).toEqual([old]);
    });
  });
});
