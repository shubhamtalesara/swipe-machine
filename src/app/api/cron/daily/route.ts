import { handler, requireCronAuth } from "@/lib/api";
import { runJob } from "@/lib/jobs/runner";

export const maxDuration = 300;

/** Vercel Cron → daily discovery, metric refresh and processing. */
export const GET = handler(async (req) => {
  requireCronAuth(req);
  return runJob("daily", "cron", { budgetMs: 280_000 });
});
