import { z } from "zod";
import { handler, json } from "@/lib/api";
import { setPostCollections } from "@/lib/db/library";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = handler<Ctx>(async (req, { params }) => {
  const body = z.object({ collectionIds: z.array(z.string().uuid()) }).parse(await json(req));
  await setPostCollections((await params).id, body.collectionIds);
  return { ok: true };
});
