import { z } from "zod";
import { handler, json } from "@/lib/api";
import { getSettings, settingsSchemas, updateSettings } from "@/lib/db/settings";
import { integrationStatus } from "@/lib/env";

export const GET = handler(async () => ({
  discovery: await getSettings("discovery"),
  processing: await getSettings("processing"),
  adaptation: await getSettings("adaptation"),
  integrations: integrationStatus(),
}));

export const PUT = handler(async (req) => {
  const body = z
    .object({
      discovery: settingsSchemas.discovery.partial().optional(),
      processing: settingsSchemas.processing.partial().optional(),
      adaptation: settingsSchemas.adaptation.partial().optional(),
    })
    .parse(await json(req));
  // zod .partial() still applies defaults; only persist keys the client sent.
  const raw = (await req.clone().json().catch(() => ({}))) as Record<string, Record<string, unknown>>;
  const pick = <T extends object>(parsed: T | undefined, sent: Record<string, unknown> | undefined) =>
    parsed && sent ? (Object.fromEntries(Object.entries(parsed).filter(([k]) => k in sent)) as Partial<T>) : undefined;
  const d = pick(body.discovery, raw.discovery);
  const p = pick(body.processing, raw.processing);
  const a = pick(body.adaptation, raw.adaptation);
  if (d) await updateSettings("discovery", d);
  if (p) await updateSettings("processing", p);
  if (a) await updateSettings("adaptation", a);
  return { ok: true };
});
