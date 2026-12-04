import "server-only";
import { db } from "./client";
import type { JobRunDTO } from "./types";
import { errorMessage } from "@/lib/http";

export type JobName = "daily" | "discover" | "refresh" | "process" | "creator_pull" | "manual_add";
export type JobTrigger = "cron" | "manual" | "cli";

export class JobLogger {
  private entries: { at: string; level: string; message: string }[] = [];
  stats: Record<string, number | string> = {};
  errors = 0;

  constructor(public id: string) {}

  info(message: string) {
    this.entries.push({ at: new Date().toISOString(), level: "info", message });
    if (process.env.NODE_ENV !== "test") console.log(`[job ${this.id.slice(0, 8)}] ${message}`);
  }
  warn(message: string) {
    this.entries.push({ at: new Date().toISOString(), level: "warn", message });
    console.warn(`[job ${this.id.slice(0, 8)}] ${message}`);
  }
  error(message: string, err?: unknown) {
    this.errors++;
    const m = err ? `${message}: ${errorMessage(err)}` : message;
    this.entries.push({ at: new Date().toISOString(), level: "error", message: m });
    console.error(`[job ${this.id.slice(0, 8)}] ${m}`);
  }
  add(stat: string, n = 1) {
    this.stats[stat] = (Number(this.stats[stat]) || 0) + n;
  }
  async flush() {
    await db()`update job_runs set log = ${db().json(this.entries.slice(-500) as never)}, stats = ${db().json(this.stats as never)} where id = ${this.id}`;
  }
}

/** Returns null if an identical job is already running (simple overlap guard). */
export async function startJob(job: JobName, trigger: JobTrigger): Promise<JobLogger | null> {
  const sql = db();
  // Expire stale runs (crashed/timed out functions) after 20 minutes.
  await sql`update job_runs set status = 'failed', error = 'timed out', finished_at = now()
            where status = 'running' and started_at < now() - interval '20 minutes'`;
  const running = await sql`select id from job_runs where status = 'running' and job = ${job} limit 1`;
  if (running.length) return null;
  const [row] = await sql<{ id: string }[]>`insert into job_runs (job, trigger) values (${job}, ${trigger}) returning id`;
  return new JobLogger(row.id);
}

export async function finishJob(logger: JobLogger, fatal?: unknown) {
  const status = fatal ? "failed" : logger.errors > 0 ? "partial" : "succeeded";
  await logger.flush();
  await db()`update job_runs set status = ${status}, finished_at = now(), error = ${fatal ? errorMessage(fatal) : null}
             where id = ${logger.id}`;
  return status;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapRun(r: any): JobRunDTO {
  return {
    id: r.id,
    job: r.job,
    trigger: r.trigger,
    status: r.status,
    startedAt: r.started_at.toISOString(),
    finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
    stats: r.stats ?? {},
    log: r.log ?? [],
    error: r.error,
  };
}

export async function listJobRuns(limit = 20): Promise<JobRunDTO[]> {
  const rows = await db()`select * from job_runs order by started_at desc limit ${limit}`;
  return rows.map(mapRun);
}

export async function getJobRun(id: string): Promise<JobRunDTO | null> {
  const rows = await db()`select * from job_runs where id = ${id}`;
  return rows[0] ? mapRun(rows[0]) : null;
}
