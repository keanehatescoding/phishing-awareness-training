import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import path from "path";

async function main() {
  const pool = new Pool({ connectionTimeoutMillis: 5_000, connectionString: process.env.DATABASE_URL, max: 1 });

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
