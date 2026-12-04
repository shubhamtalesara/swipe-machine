import { z } from "zod";
import { ApiError, handler, json } from "@/lib/api";
import { deleteAdaptation, updateAdaptation } from "@/lib/adaptation/service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const body = z
    .object({ editedText: z.string().nullable().optional(), title: z.string().max(200).nullable().optional() })
    .parse(await json(req));
  const row = await updateAdaptation((await params).id, body);
  if (!row) throw new ApiError(404, "Adaptation not found");
  return row;
});

export const DELETE = handler<Ctx>(async (_req, { params }) => {
  await deleteAdaptation((await params).id);
  return { ok: true };
});
