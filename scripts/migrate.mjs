// Programmatic migrator, used by `npm run db:migrate` and the migrator container.
// Plain ESM that only needs runtime dependencies.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
let pool;

try {
  pool = new pg.Pool({ connectionString });
  await migrate(drizzle(pool), { migrationsFolder });
  console.log("Migrations applied");
} catch (error) {
  // Message only: the full error object can carry the connection string.
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exitCode = 1;
} finally {
  await pool?.end();
}
