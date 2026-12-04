import "server-only";
import { finishJob, startJob, type JobLogger, type JobName, type JobTrigger } from "@/lib/db/jobs";
import { getSettings } from "@/lib/db/settings";
import { refreshMetrics, runDiscovery } from "@/lib/discovery/engine";
import { analyzePost, pendingAnalyses, triagePosts } from "@/lib/analysis/service";
import { pendingTranscripts, transcribe } from "@/lib/transcription/service";
import { getTranscriptionProvider } from "@/lib/transcription/providers";
import { getProvider } from "@/lib/ai";
import { mapLimit } from "@/lib/http";

export interface RunOptions {
  /** Stop starting new work after this many ms (serverless time limits). */
  budgetMs?: number;
}

class Deadline {
  private end: number;
  constructor(ms?: number) {
    this.end = ms ? Date.now() + ms : Number.POSITIVE_INFINITY;
  }
  get passed() {
    return Date.now() > this.end;
  }
}

/** Triage → transcribe → analyze, bounded by per-run limits and the time budget. */
export async function runProcessing(log: JobLogger, deadline: Deadline) {
  const s = await getSettings("processing");
  const ai = getProvider("triage").isConfigured();

  if (s.autoTriage && ai && !deadline.passed) {
    const r = await triagePosts(s.triagePerRun);
    log.add("triaged", r.processed);
    if (r.failed) log.warn(`Triage failed for ${r.failed} posts`);
    if (r.processed) log.info(`AI triage scored ${r.processed} posts`);
  } else if (!ai) {
    log.info("AI triage skipped (XAI_API_KEY not set) — using heuristic relevance only");
  }

  if (s.autoTranscribe && !deadline.passed) {
    if (!getTranscriptionProvider()) {
      log.info("Transcription skipped — no provider configured");
    } else {
      const queue = await pendingTranscripts(s.transcribePerRun, s.transcribeMinRelevance);
      await mapLimit(queue, 3, async ({ id }) => {
        if (deadline.passed) return;
        const status = await transcribe(id);
        log.add(`transcripts_${status}`);
      });
      if (queue.length) log.info(`Transcription: processed ${queue.length} videos`);
    }
  }

  if (s.autoAnalyze && getProvider("analysis").isConfigured() && !deadline.passed) {
    const queue = await pendingAnalyses(s.analyzePerRun);
    await mapLimit(queue, 2, async ({ post_id }) => {
      if (deadline.passed) return;
      const r = await analyzePost(post_id);
      log.add(`analyses_${r.status}`);
      if (r.status === "failed") log.warn(`Analysis failed for ${post_id}: ${r.error}`);
    });
    if (queue.length) log.info(`Analysis: processed ${queue.length} transcripts`);
  }
  if (deadline.passed) log.warn("Time budget reached — remaining items will be processed on the next run");
}

/**
 * Run a named job with logging + overlap protection.
 * Returns the job id (or null if the same job is already running).
 */
export async function runJob(job: Extract<JobName, "daily" | "discover" | "refresh" | "process">, trigger: JobTrigger, opts: RunOptions = {}) {
  const log = await startJob(job, trigger);
  if (!log) return { jobId: null, status: "already_running" as const };
  const deadline = new Deadline(opts.budgetMs);
  try {
    log.info(`Starting ${job} (${trigger})`);
    if (job === "daily" || job === "discover") {
      try {
        await runDiscovery(log);
      } catch (err) {
        log.error("Discovery failed", err);
      }
      await log.flush();
    }
    if ((job === "daily" || job === "refresh") && !deadline.passed) {
      await refreshMetrics(log);
      await log.flush();
    }
    if ((job === "daily" || job === "process") && !deadline.passed) {
      await runProcessing(log, deadline);
    }
    const status = await finishJob(log);
    return { jobId: log.id, status };
  } catch (err) {
    log.error("Job crashed", err);
    const status = await finishJob(log, err);
    return { jobId: log.id, status };
  }
}

/** Fire-and-forget wrapper for API routes (work continues after the response via `after`). */
export type JobKind = Parameters<typeof runJob>[0];
