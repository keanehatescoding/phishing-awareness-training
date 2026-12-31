import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import path from "path";

async function main() {
  const pool = new Pool({ connectionTimeoutMillis: 5_000, connectionString: process.env.DATABASE_URL, max: 1 });
  // An idle client emits "error" when Postgres restarts or the network drops.
  // Without a listener Node treats that as an unhandled error and exits.
  pool.on("error", (err) => {
    console.error("Unexpected error on idle Postgres client", err);
  });

  try {
    const migrationsFolder = path.resolve(process.cwd(), "./drizzle");
    console.log("Running migrations from:", migrationsFolder);
    const client = await pool.connect();
    try {
      await migrate(drizzle({ client }), { migrationsFolder });
      client.release();
    } catch (err) {
      client.release(err as Error);
      throw err;
    }
    console.log("Migrations complete!");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
