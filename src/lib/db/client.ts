import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";


const globalForDb = globalThis as unknown as { __swipeSql?: ReturnType<typeof connect> };

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add your Supabase Postgres connection string to the environment.");
    this.name = "DatabaseNotConfiguredError";
  }
}

export function isDbConfigured() {
  return Boolean(env.databaseUrl());
}

/**
 * Strip query parameters (e.g. `?sslmode=require&supa=…` from Supabase/Vercel
 * strings): postgres.js would forward unknown ones to the server as settings.
 */
export function cleanDatabaseUrl(raw: string) {
  try {
    const u = new URL(raw);
    u.search = "";
    return u.toString();
  } catch {
    return raw;
  }
}

function connect(raw: string) {
  const url = cleanDatabaseUrl(raw);
  const local = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_SIZE ?? 5),
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: false,
    ssl: local ? false : "require",
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
    types: {
      // return bigint (view counts) and numeric columns as JS numbers
      bigint: { to: 20, from: [20], serialize: (x: number) => x.toString(), parse: (x: string) => Number(x) },
      numeric: { to: 1700, from: [1700], serialize: (x: number) => x.toString(), parse: (x: string) => Number(x) },
    },
  });
}
type Sql = ReturnType<typeof connect>;

/** Lazily-created, process-wide connection pool. */
export function db(): Sql {
  const url = env.databaseUrl();
  if (!url) throw new DatabaseNotConfiguredError();
  globalForDb.__swipeSql ??= connect(url);
  return globalForDb.__swipeSql;
}
