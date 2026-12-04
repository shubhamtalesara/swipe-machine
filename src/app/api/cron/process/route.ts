import { handler, requireCronAuth } from "@/lib/api";
import { runJob } from "@/lib/jobs/runner";

export const maxDuration = 300;

/** Vercel Cron → drain the transcription / analysis queue. */
export const GET = handler(async (req) => {
  requireCronAuth(req);
  return runJob("process", "cron", { budgetMs: 280_000 });
});
