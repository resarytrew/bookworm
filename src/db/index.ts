import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & {
  folioPostgresPool?: Pool;
  folioLocalDb?: ReturnType<typeof openLocalDb>;
};

async function openLocalDb() {
  const [{ PGlite }, { drizzle: drizzleLocal }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const client = new PGlite(resolve(process.env.BOOKWORM_LOCAL_PREVIEW === "1" ? ".folio-db-preview" : ".folio-db"));
  try {
    const db = drizzleLocal(client);
    await migrate(db, { migrationsFolder: resolve("drizzle") });
    return db;
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

export async function getDb() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = (globalForDb.folioPostgresPool ??= new Pool({ connectionString: url }));
    return drizzle(pool);
  }

  if (process.env.NODE_ENV === "production" && process.env.BOOKWORM_LOCAL_PREVIEW !== "1") {
    throw new Error("DATABASE_URL is required in production");
  }

  return (globalForDb.folioLocalDb ??= openLocalDb().catch((error) => {
    delete globalForDb.folioLocalDb;
    throw error;
  }));
}
