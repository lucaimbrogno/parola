import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

const cache = globalThis as unknown as {
  parolaPool?: pg.Pool;
  parolaLocal?: Promise<PGlite>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.parolaPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.parolaPool.query(text, params)).rows as T[];
  }
  cache.parolaLocal ??= startLocal().catch((error: unknown) => {
    cache.parolaLocal = undefined;
    throw error;
  });
  return (await (await cache.parolaLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const dir = path.join(process.cwd(), ".pglite");
  const db = new PGlite(dir);
  await db.waitReady;

  await db.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const doneRows = await db.query<{ name: string }>(
    "select name from schema_migrations",
  );
  const done = new Set(doneRows.rows.map((r) => r.name));

  const migDir = path.join(process.cwd(), "migrations");
  const files = (await readdir(migDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (done.has(file)) continue;
    const contents = await readFile(path.join(migDir, file), "utf8");
    await db.exec(contents);
    await db.query("insert into schema_migrations (name) values ($1)", [file]);
  }
  return db;
}
