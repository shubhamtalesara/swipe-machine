import { z } from "zod";
import { handler, json } from "@/lib/api";
import { allTags, createCollection, listCollections } from "@/lib/db/library";

export const GET = handler(async () => ({ collections: await listCollections(), tags: await allTags() }));

export const POST = handler(async (req) => {
  const body = z.object({ name: z.string().trim().min(1).max(80), description: z.string().max(300).nullable().optional() }).parse(await json(req));
  return { id: await createCollection(body.name, body.description) };
});
