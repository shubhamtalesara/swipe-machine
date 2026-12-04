import { after } from "next/server";
import { z } from "zod";
import { ApiError, handler, json } from "@/lib/api";
import { listJobRuns } from "@/lib/db/jobs";
import { db } from "@/lib/db/client";
import { runJob } from "@/lib/jobs/runner";

export const maxDuration = 300;

export const GET = handler(async () => ({ runs: await listJobRuns(25) }));

/** Manual refresh: start a job in the background and return immediately. */
export const POST = handler(async (req) => {
  const body = z.object({ job: z.enum(["daily", "discover", "refresh", "process"]) }).parse(await json(req));
  const running = await db()`select id from job_runs where status = 'running' and job = ${body.job}
                             and started_at > now() - interval '20 minutes' limit 1`;
  if (running.length) throw new ApiError(409, `A ${body.job} job is already running`, "already_running");
  after(async () => {
    await runJob(body.job, "manual", { budgetMs: 280_000 });
  });
  return { started: true, job: body.job };
});
