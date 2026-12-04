/**
 * Applies supabase/migrations/*.sql in order to DATABASE_URL.
 * Usage: npm run db:migrate
 * (If you use the Supabase CLI instead, `supabase db push` applies the same files.)
 */
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const sql = postgres(url, { prepare: false, ssl: local ? false : "require", onnotice: () => {} });
  try {
    await sql`create table if not exists _app_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const applied = new Set((await sql<{ name: string }[]>`select name from _app_migrations`).map((r) => r.name));
    const dir = join(process.cwd(), "supabase", "migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      if (applied.has(f)) continue;
      process.stdout.write(`Applying ${f}… `);
      await sql.begin(async (tx) => {
        await tx.unsafe(readFileSync(join(dir, f), "utf8"));
        await tx`insert into _app_migrations (name) values (${f})`;
      });
      console.log("done");
    }
    console.log("Database is up to date.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
