import { z } from "zod";
import { handler, json } from "@/lib/api";
import { listCreatives } from "@/lib/db/posts";
import { addPostByUrl } from "@/lib/discovery/engine";
import type { SortKey } from "@/lib/db/types";

const num = (v: string | null) => (v && !Number.isNaN(Number(v)) ? Number(v) : undefined);

export const GET = handler(async (req) => {
  const p = new URL(req.url).searchParams;
  return listCreatives({
    q: p.get("q") ?? undefined,
    sort: (p.get("sort") as SortKey) ?? undefined,
    creator: p.get("creator") ?? undefined,
    contentType: p.get("type") ?? undefined,
    minLikes: num(p.get("minLikes")),
    minRelevance: num(p.get("minRelevance")),
    from: p.get("from") ?? undefined,
    to: p.get("to") ?? undefined,
    savedOnly: p.get("saved") === "1",
    collectionId: p.get("collection") ?? undefined,
    transcript: (p.get("transcript") as "completed" | "pending" | "failed" | null) ?? undefined,
    includeHidden: p.get("hidden") === "1",
    limit: num(p.get("limit")),
    offset: num(p.get("offset")),
  });
});

/** Add a post manually by URL. */
export const POST = handler(async (req) => {
  const body = z.object({ url: z.string().min(5) }).parse(await json(req));
  return addPostByUrl(body.url);
});
