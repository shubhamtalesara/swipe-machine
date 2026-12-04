import { z } from "zod";
import { handler, json } from "@/lib/api";
import { adaptScript } from "@/lib/adaptation/service";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

/** "Adapt for my brand" — original transcript + your configured prompt → Grok. */
export const POST = handler<Ctx>(async (req, { params }) => {
  const body = z.object({ transcriptId: z.string().uuid().optional() }).parse(await json(req).catch(() => ({})));
  return adaptScript((await params).id, body.transcriptId);
});
