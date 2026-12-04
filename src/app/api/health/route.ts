import { handler } from "@/lib/api";
import { db, isDbConfigured } from "@/lib/db/client";

export const GET = handler(async () => {
  if (!isDbConfigured()) return { ok: false, database: "not_configured" };
  await db()`select 1`;
  return { ok: true, database: "ok" };
});
