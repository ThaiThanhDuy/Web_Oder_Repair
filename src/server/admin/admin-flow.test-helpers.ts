// Fixtures of admin-flow.integration.test.ts. That file mocks next/headers.
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { vi } from "vitest";
import { adminSessions } from "@/server/db/schema";
import type { DbTx } from "@/server/db/types";
import { getAdminSession, startAdminSession } from "./auth";
import { parseAdminConfig, type AdminConfig } from "./config";
import { hashSessionToken, newSessionToken } from "./session";

/** A hash string in the stored format; unique, so the tag is the test's own. */
export function configFor(username: string): AdminConfig {
  const part = (bytes: number) => randomBytes(bytes).toString("base64url");
  const { config } = parseAdminConfig(
    {
      ADMIN_USERNAME: username,
      ADMIN_PASSWORD_HASH: `argon2id.v19.m19456.t2.p1.${part(16)}.${part(32)}`,
    },
    { argon2Available: true },
  );
  if (!config.configured) throw new Error("test: bad config");
  return config;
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
    async logIn() {
      activate();
      await startAdminSession(newSessionToken());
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
