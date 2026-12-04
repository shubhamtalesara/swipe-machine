import { ApiError, handler } from "@/lib/api";
import { getJobRun } from "@/lib/db/jobs";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler<Ctx>(async (_req, { params }) => {
  const run = await getJobRun((await params).id);
  if (!run) throw new ApiError(404, "Job not found");
  return run;
});
