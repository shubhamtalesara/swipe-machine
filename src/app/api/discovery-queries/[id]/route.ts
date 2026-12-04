import { z } from "zod";
import { handler, json } from "@/lib/api";
import { deleteDiscoveryQuery, upsertDiscoveryQuery } from "@/lib/db/library";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const body = z
    .object({ label: z.string().trim().min(1).max(80), query: z.string().trim().min(2).max(400), enabled: z.boolean() })
    .parse(await json(req));
  await upsertDiscoveryQuery({ id: (await params).id, ...body });
  return { ok: true };
});

export const DELETE = handler<Ctx>(async (_req, { params }) => {
  await deleteDiscoveryQuery((await params).id);
  return { ok: true };
});
