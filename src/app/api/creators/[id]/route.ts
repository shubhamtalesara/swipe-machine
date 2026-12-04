import { z } from "zod";
import { ApiError, handler, json } from "@/lib/api";
import { updateCreatorFlags } from "@/lib/db/creators";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const body = z
    .object({ isFollowed: z.boolean().optional(), isPrioritized: z.boolean().optional(), isExcluded: z.boolean().optional() })
    .parse(await json(req));
  const row = await updateCreatorFlags((await params).id, body);
  if (!row) throw new ApiError(404, "Creator not found");
  return row;
});
