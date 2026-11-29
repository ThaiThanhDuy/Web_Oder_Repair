import "server-only";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getServerEnv } from "@/server/env";
import * as schema from "./schema";

const globalForDb = globalThis as typeof globalThis & { dbPool?: Pool };

let pool: Pool | undefined;
let db: NodePgDatabase<typeof schema> | undefined;

function createPool(connectionString: string): Pool {
  const created = new Pool({
    connectionString,
    max: 10,
    // pg waits forever by default, which would hang the health check.
    connectionTimeoutMillis: 5_000,
  });
  // Without a listener, an error on an idle client (e.g. DB restart) crashes
  // the process. The error is not logged, so no connection details can leak.
  created.on("error", () => {
    console.error("Idle database connection error");
  });
  return created;
}

/** Lazy singleton: creates pg Pool (max 10) from getServerEnv().DATABASE_URL on first call.
 *  In development, cache pool on globalThis to survive hot reload. No connection at import time. */
export function getDb(): NodePgDatabase<typeof schema> {
  if (db) return db;

  const env = getServerEnv();
  pool = globalForDb.dbPool ?? createPool(env.DATABASE_URL);
  if (env.NODE_ENV === "development") globalForDb.dbPool = pool;
  db = drizzle(pool, { schema });
  return db;
}

/** Runs `select 1`; returns true/false, never throws, never logs connection strings. */
export async function pingDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

/** Ends the pool (tests / graceful shutdown). */
export async function closeDb(): Promise<void> {
  const current = pool ?? globalForDb.dbPool;
  pool = undefined;
  db = undefined;
  globalForDb.dbPool = undefined;
  await current?.end();
}
