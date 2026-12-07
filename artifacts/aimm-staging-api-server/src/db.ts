import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import * as schema from "./schema";

// This path is fixed: no DATABASE_URL, no managed database connection, no rows
// copied from Main, and no configurable remote database fallback.
const dataDir = path.resolve(import.meta.dirname, "../../../.local/aimm-staging-data");
await mkdir(dataDir, { recursive: true });
const client = new PGlite(dataDir);
await client.waitReady;
await client.exec("CREATE TABLE IF NOT EXISTS staging_schema_version (version integer PRIMARY KEY)");
const state = await client.query("SELECT version FROM staging_schema_version");
if (state.rows.length === 0) {
  await client.transaction(async tx => {
    await tx.exec(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
    await tx.exec("INSERT INTO staging_schema_version VALUES (1)");
  });
}
export const db = drizzle(client, { schema });
export const localClient = client;
export * from "./schema";
