import { z } from "zod";
import { ApiError, handler, json } from "@/lib/api";
import { getCreative, setPostHidden } from "@/lib/db/posts";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler<Ctx>(async (_req, { params }) => {
  const item = await getCreative((await params).id);
  if (!item) throw new ApiError(404, "Creative not found");
  return item;
});

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const body = z.object({ hidden: z.boolean() }).parse(await json(req));
  await setPostHidden((await params).id, body.hidden);
  return { ok: true };
});
