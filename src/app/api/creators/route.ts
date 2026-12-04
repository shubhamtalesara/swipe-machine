import { z } from "zod";
import { handler, json } from "@/lib/api";
import { getCreatorByHandle, listCreators, type CreatorSort, type CreatorView } from "@/lib/db/creators";
import { addCreatorByHandle } from "@/lib/discovery/engine";

export const GET = handler(async (req) => {
  const p = new URL(req.url).searchParams;
  const handle = p.get("handle");
  if (handle) {
    const c = await getCreatorByHandle(handle.replace(/^@/, ""));
    return { creators: c ? [c] : [] };
  }
  return {
    creators: await listCreators({
      view: (p.get("view") as CreatorView) ?? "all",
      q: p.get("q") ?? undefined,
      sort: (p.get("sort") as CreatorSort) ?? undefined,
    }),
  };
});

export const POST = handler(async (req) => {
  const body = z.object({ handle: z.string().min(1).max(100) }).parse(await json(req));
  return { id: await addCreatorByHandle(body.handle) };
});
