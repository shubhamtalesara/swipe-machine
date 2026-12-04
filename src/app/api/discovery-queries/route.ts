import { z } from "zod";
import { handler, json } from "@/lib/api";
import { listDiscoveryQueries, upsertDiscoveryQuery } from "@/lib/db/library";

export const GET = handler(async () => ({ queries: await listDiscoveryQueries() }));

export const POST = handler(async (req) => {
  const body = z
    .object({ label: z.string().trim().min(1).max(80), query: z.string().trim().min(2).max(400), enabled: z.boolean().optional() })
    .parse(await json(req));
  return { id: await upsertDiscoveryQuery(body) };
});
