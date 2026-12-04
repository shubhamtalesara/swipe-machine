import { z } from "zod";
import { handler, json } from "@/lib/api";
import { integrationStatus, STORABLE_KEYS } from "@/lib/env";
import { saveStoredKeys } from "@/lib/runtime";

/** Save API keys pasted in Settings. Values are write-only: responses only say where each key comes from. */
export const PUT = handler(async (req) => {
  const shape = Object.fromEntries(STORABLE_KEYS.map((k) => [k, z.string().max(500).optional()]));
  const body = z.object(shape).strict().parse(await json(req)) as Partial<Record<(typeof STORABLE_KEYS)[number], string>>;
  await saveStoredKeys(body);
  return { ok: true, integrations: integrationStatus() };
});
