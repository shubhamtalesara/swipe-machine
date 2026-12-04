import "server-only";
import { db } from "./client";
import { MIGRATIONS } from "./migrations";

let ready: Promise<void> | null = null;

/**
 * Create / upgrade the database tables automatically — no manual SQL step.
 * Runs once per server process; an advisory lock stops two cold starts
 * from migrating at the same time.
 */
export function ensureSchema(): Promise<void> {
  ready ??= migrate().catch((err) => {
    ready = null; // retry on the next request
    throw err;
  });
  return ready;
}

export async function migrate(log: (m: string) => void = () => {}) {
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('swipe_machine_migrations'))`;
    await tx`create table if not exists _app_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const applied = new Set((await tx<{ name: string }[]>`select name from _app_migrations`).map((r) => r.name));
    for (const m of MIGRATIONS) {
      if (applied.has(m.name)) continue;
      log(`Applying ${m.name}`);
      await tx.unsafe(m.sql);
      await tx`insert into _app_migrations (name) values (${m.name})`;
    }
  });
}
