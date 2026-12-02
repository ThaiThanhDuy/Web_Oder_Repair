// Session rules end to end: real auth, repositories and Server Actions. Only
// the cookie jar and Next's cache are fake; accounts are created in the
// rolled-back transaction.
//
// The database may hold real rows, and login / logout-all delete sessions they
// did not create. So getDb() returns ONLY the transaction of the running case,
// which is always rolled back; outside one it throws, never opening a pool.
import { randomUUID } from "node:crypto";
import { eq, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { logoutAction, logoutAllAction } from "@/app/admin/actions";
import { updateRequestAction } from "@/app/admin/yeu-cau/[id]/actions";
import { UPDATE_INITIAL_STATE } from "@/lib/admin";
import * as schema from "@/server/db/schema";
import { requestStatusEvents } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { age, device, newAccount, rowOf } from "./admin-flow.test-helpers";
import { requireAdmin } from "./auth";
import {
  readRequest,
  SEEDED_VERSION,
  seedRequest,
} from "./requests-repo.test-helpers";
import { hashSessionToken, newSessionToken } from "./session";

const state = vi.hoisted(() => ({
  tx: undefined as unknown,
  available: true,
}));

vi.mock("@/server/db/client", () => ({
  getDb: () => {
    if (!state.tx) throw new Error("test: no rolled-back transaction");
    return state.tx;
  },
}));
vi.mock("./config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./config")>()),
  adminAvailable: () => state.available,
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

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
      state.tx = tx;
      try {
        await run(tx);
      } finally {
        state.tx = undefined;
      }
      tx.rollback();
    }),
  ).rejects.toThrow(TransactionRollbackError);
}

const toLogin = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin\/dang-nhap;/),
};

beforeEach(() => {
  state.available = true;
});

describe("admin session, end to end", () => {
  it("is valid after login, carries the account and stores only the token hash", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx, { role: "collaborator" });
      const phone = device();
      const token = await phone.logIn(accountId);

      await expect(phone.session()).resolves.toMatchObject({
        tokenHash: hashSessionToken(token),
        accountId,
        role: "collaborator",
        mustChangePassword: false,
      });
      const row = await rowOf(tx, token);
      expect(row).toBeDefined();
      expect(JSON.stringify(row)).not.toContain(token);
    });
  });

  it("rejects the stored hash presented as a cookie", async () => {
    await withRollback(async (tx) => {
      const token = await device().logIn(await newAccount(tx));
      const thief = device();
      thief.plant(hashSessionToken(token));

      await expect(thief.session()).resolves.toBeNull();
    });
  });

  it("never adopts a cookie planted before login", async () => {
    await withRollback(async (tx) => {
      const phone = device();
      const planted = newSessionToken();
      phone.plant(planted);

      const token = await phone.logIn(await newAccount(tx));

      expect(token).not.toBe(planted);
      expect(await rowOf(tx, planted)).toBeUndefined();
      const attacker = device();
      attacker.plant(planted);
      await expect(attacker.session()).resolves.toBeNull();
    });
  });

  it.each(["seen", "expiry"] as const)(
    "ends when the session is too old by %s",
    async (column) => {
      await withRollback(async (tx) => {
        const phone = device();
        const token = await phone.logIn(await newAccount(tx));
        await age(tx, token, column);

        await expect(phone.session()).resolves.toBeNull();
        // The refused request must not revive it.
        await expect(phone.session()).resolves.toBeNull();
      });
    },
  );

  it("ends at the next request when the account is disabled", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const phone = device();
      await phone.logIn(accountId);
      await expect(phone.session()).resolves.not.toBeNull();

      await tx
        .update(schema.staffAccounts)
        .set({ disabledAt: new Date() })
        .where(eq(schema.staffAccounts.id, accountId));

      await expect(phone.session()).resolves.toBeNull();
    });
  });

  it("is refused while the admin is unavailable", async () => {
    await withRollback(async (tx) => {
      const phone = device();
      await phone.logIn(await newAccount(tx));
      state.available = false;

      await expect(phone.session()).resolves.toBeNull();
    });
  });

  it("sends a must-change account to the password page, except for allowPasswordChange", async () => {
    await withRollback(async (tx) => {
      const phone = device();
      await phone.logIn(await newAccount(tx, { mustChange: true }));
      phone.activate();

      await expect(requireAdmin()).rejects.toMatchObject({
        digest: expect.stringMatching(
          /^NEXT_REDIRECT;[a-z]+;\/admin\/doi-mat-khau;/,
        ),
      });
      await expect(
        requireAdmin({ allowPasswordChange: true }),
      ).resolves.toMatchObject({ mustChangePassword: true });
    });
  });

  it("cannot be replayed after logout; other devices stay in", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const phone = device();
      const laptop = device();
      const token = await phone.logIn(accountId);
      await laptop.logIn(accountId);

      phone.activate();
      await expect(logoutAction()).rejects.toMatchObject(toLogin);

      expect(phone.token()).toBeUndefined();
      expect(await rowOf(tx, token)).toBeUndefined();
      const thief = device();
      thief.plant(token);
      await expect(thief.session()).resolves.toBeNull();
      await expect(laptop.session()).resolves.not.toBeNull();
    });
  });

  it("ends every device of the account after logout-all, and no other account", async () => {
    await withRollback(async (tx) => {
      const accountId = await newAccount(tx);
      const phone = device();
      const laptop = device();
      const colleague = device();
      await phone.logIn(accountId);
      await laptop.logIn(accountId);
      await colleague.logIn(await newAccount(tx, { role: "technician" }));

      phone.activate();
      await expect(logoutAllAction()).rejects.toMatchObject(toLogin);

      await expect(laptop.session()).resolves.toBeNull();
      await expect(colleague.session()).resolves.not.toBeNull();
    });
  });

  it.each([
    ["logoutAction", logoutAction],
    ["logoutAllAction", logoutAllAction],
  ])("survives a forged %s from a stranger", async (_name, action) => {
    await withRollback(async (tx) => {
      const phone = device();
      await phone.logIn(await newAccount(tx));
      const stranger = device();
      stranger.plant(newSessionToken());

      stranger.activate();
      await expect(action()).rejects.toMatchObject(toLogin);

      await expect(phone.session()).resolves.not.toBeNull();
    });
  });
});

describe("updateRequestAction, end to end", () => {
  function updateForm(id: string, version = SEEDED_VERSION): FormData {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("status", "done");
    fd.set("note", `test-${randomUUID()}`);
    fd.set("version", version);
    // Not part of the form: must never reach the row.
    fd.set("customerName", "forged");
    fd.set("phone", "+84999999999");
    fd.set("createdAt", "2000-01-01T00:00:00Z");
    return fd;
  }

  const historyOf = (tx: DbTx, id: string) =>
    tx
      .select({ to: requestStatusEvents.toStatus })
      .from(requestStatusEvents)
      .where(eq(requestStatusEvents.requestId, id));

  const customerOf = async (tx: DbTx, id: string) =>
    (
      await tx
        .select({
          customerName: schema.repairRequests.customerName,
          phone: schema.repairRequests.phone,
          createdAt: schema.repairRequests.createdAt,
        })
        .from(schema.repairRequests)
        .where(eq(schema.repairRequests.id, id))
    )[0];

  it("writes nothing for a replayed cookie after logout", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx);
      const before = await readRequest(tx, id);
      const phone = device();
      const token = await phone.logIn(await newAccount(tx));
      phone.activate();
      await expect(logoutAction()).rejects.toMatchObject(toLogin);
      const thief = device();
      thief.plant(token);

      thief.activate();
      await expect(
        updateRequestAction(UPDATE_INITIAL_STATE, updateForm(id)),
      ).rejects.toMatchObject(toLogin);

      expect(await readRequest(tx, id)).toEqual(before);
      expect(await historyOf(tx, id)).toEqual([]);
    });
  });

  it("ignores extra fields and records a double submit once", async () => {
    await withRollback(async (tx) => {
      const id = await seedRequest(tx);
      const customer = await customerOf(tx, id);
      const phone = device();
      await phone.logIn(await newAccount(tx));
      const fd = updateForm(id);

      await expect(
        updateRequestAction(UPDATE_INITIAL_STATE, fd),
      ).resolves.toEqual({ status: "saved" });
      await expect(
        updateRequestAction(UPDATE_INITIAL_STATE, fd),
      ).resolves.toMatchObject({ status: "conflict" });

      expect(await customerOf(tx, id)).toEqual(customer);
      expect(await historyOf(tx, id)).toEqual([{ to: "done" }]);
    });
  });
});
