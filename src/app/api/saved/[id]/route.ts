import { z } from "zod";
import { handler, json } from "@/lib/api";
import { savePost, unsavePost } from "@/lib/db/library";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = handler<Ctx>(async (req, { params }) => {
  const body = z
    .object({ notes: z.string().max(20_000).nullable().optional(), tags: z.array(z.string().max(60)).max(50).optional() })
    .parse(await json(req).catch(() => ({})));
  const tags = body.tags?.map((t) => t.trim().toLowerCase()).filter(Boolean);
  await savePost((await params).id, { notes: body.notes, tags: tags ? [...new Set(tags)] : undefined });
  return { ok: true };
});

export const DELETE = handler<Ctx>(async (_req, { params }) => {
  await unsavePost((await params).id);
  return { ok: true };
});
