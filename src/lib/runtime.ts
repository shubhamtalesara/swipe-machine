import "server-only";
import { db, isDbConfigured } from "@/lib/db/client";
import { ensureSchema } from "@/lib/db/schema";
import { setStoredKeys, STORABLE_KEYS, type StorableKey } from "@/lib/env";

let loadedAt = 0;

/** Make sure tables exist and API keys saved in Settings are loaded. Cheap after the first call. */
export async function prepareRuntime() {
  if (!isDbConfigured()) return;
  await ensureSchema();
  if (Date.now() - loadedAt < 15_000) return;
  await reloadStoredKeys();
}

export async function reloadStoredKeys() {
  const rows = await db()<{ value: Record<string, string> }[]>`select value from settings where key = 'api_keys'`;
  setStoredKeys(rows[0]?.value ?? {});
  loadedAt = Date.now();
}

/** Save keys pasted in Settings. Empty string = remove. Values are never returned to the browser. */
export async function saveStoredKeys(patch: Partial<Record<StorableKey, string>>) {
  const rows = await db()<{ value: Record<string, string> }[]>`select value from settings where key = 'api_keys'`;
  const next: Record<string, string> = { ...(rows[0]?.value ?? {}) };
  for (const k of STORABLE_KEYS) {
    if (!(k in patch)) continue;
    const v = patch[k]?.trim() ?? "";
    if (v) next[k] = v;
    else delete next[k];
  }
  await db()`
    insert into settings (key, value, updated_at) values ('api_keys', ${db().json(next)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  await reloadStoredKeys();
}
