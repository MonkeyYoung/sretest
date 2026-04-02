import { randomUUID } from "node:crypto";
import { Pool } from "pg";

export type PostgresTestContext = {
  pool: Pool;
  schema: string;
  cleanup: () => Promise<void>;
};

export async function withPostgresTestDatabase(): Promise<PostgresTestContext> {
  const connectionString = process.env.API_MONITOR_DATABASE_URL;
  if (!connectionString) {
    throw new Error("API_MONITOR_DATABASE_URL is required for PostgreSQL tests");
  }

  const schema = `test_${randomUUID().replace(/-/g, "")}`;
  const adminPool = new Pool({ connectionString });
  await adminPool.query(`CREATE SCHEMA "${schema}"`);

  const pool = new Pool({
    connectionString,
    options: `-c search_path=${schema},public`
  });

  return {
    pool,
    schema,
    cleanup: async () => {
      await pool.end();
      await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await adminPool.end();
    }
  };
}
