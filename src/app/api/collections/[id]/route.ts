import { z } from "zod";
import { handler, json } from "@/lib/api";
import { deleteCollection, renameCollection } from "@/lib/db/library";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const body = z.object({ name: z.string().trim().min(1).max(80), description: z.string().max(300).nullable().optional() }).parse(await json(req));
  await renameCollection((await params).id, body.name, body.description);
  return { ok: true };
});

export const DELETE = handler<Ctx>(async (_req, { params }) => {
  await deleteCollection((await params).id);
  return { ok: true };
});
