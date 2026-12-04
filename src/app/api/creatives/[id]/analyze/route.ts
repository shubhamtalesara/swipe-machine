import { ApiError, handler } from "@/lib/api";
import { analyzePost } from "@/lib/analysis/service";
import { getCreative } from "@/lib/db/posts";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

export const POST = handler<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  const r = await analyzePost(id);
  if (r.status === "skipped") throw new ApiError(409, r.error ?? "Nothing to analyze");
  const item = await getCreative(id);
  return { status: r.status, error: r.error, analysis: item?.analysis ?? null };
});
