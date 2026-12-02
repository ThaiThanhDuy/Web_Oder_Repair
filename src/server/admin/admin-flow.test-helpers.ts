// Fixtures of admin-flow.integration.test.ts. That file mocks next/headers.
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { vi } from "vitest";
import type { StaffRole } from "@/lib/staff";
import { adminSessions, staffAccounts } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { createStaffAccount } from "./accounts-repo";
import { getAdminSession, startAdminSession } from "./auth";
import { hashSessionToken, newSessionToken } from "./session";

/** A staff account inside the (rolled-back) transaction; returns its id. */
export async function newAccount(
  tx: DbTx,
  opts: { role?: StaffRole; mustChange?: boolean; disabled?: boolean } = {},
): Promise<string> {
  const created = await createStaffAccount(
    {
      username: `t-${randomBytes(4).toString("hex")}`,
      displayName: "Test",
      role: opts.role ?? "admin",
      passwordHash: "not-a-real-hash",
    },
    tx,
  );
  if (!created.ok) throw new Error("test: account not created");
  await tx
    .update(staffAccounts)
    .set({
      mustChangePassword: opts.mustChange ?? false,
      disabledAt: opts.disabled ? sql`now()` : null,
    })
    .where(eq(staffAccounts.id, created.id));
  return created.id;
}

/** One browser: a cookie jar that `activate` makes current. */
export function device() {
  const stored = new Map<string, string>();
  const jar = {
    get: (name: string) =>
      stored.has(name) ? { name, value: stored.get(name)! } : undefined,
    set: (name: string, value: string) => void stored.set(name, value),
    delete: ({ name }: { name: string }) => void stored.delete(name),
  };
  const activate = () =>
    vi
      .mocked(cookies)
      .mockResolvedValue(jar as unknown as Awaited<ReturnType<typeof cookies>>);
  return {
    activate,
    token: () => stored.get("admin_session"),
    plant: (value: string) => void stored.set("admin_session", value),
    async logIn(accountId: string) {
      activate();
      await startAdminSession(accountId, newSessionToken());
      return stored.get("admin_session")!;
    },
    async session() {
      activate();
      return getAdminSession();
    },
  };
}

export const rowOf = async (tx: DbTx, token: string) =>
  (
    await tx
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.tokenHash, hashSessionToken(token)))
  )[0];

/** Moves one timestamp of a session to where it is just no longer valid. */
export async function age(tx: DbTx, token: string, column: "seen" | "expiry") {
  await tx
    .update(adminSessions)
    .set(
      column === "seen"
        ? { lastSeenAt: sql`now() - interval '168 hours'` }
        : { expiresAt: sql`now()` },
    )
    .where(eq(adminSessions.tokenHash, hashSessionToken(token)));
}
