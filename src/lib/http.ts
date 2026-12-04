/**
 * Small HTTP utilities shared by every external integration:
 * retries with exponential backoff (429 / 5xx / network), Retry-After support,
 * timeouts, and a per-key rate limiter.
 */

export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: string,
    public service: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface RetryOptions {
  service: string;
  retries?: number;
  timeoutMs?: number;
  baseDelayMs?: number;
  /** Optional limiter key; requests sharing a key share a requests-per-minute budget. */
  rateLimit?: { key: string; perMinute: number };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Sliding-window rate limiter (per process)
// ---------------------------------------------------------------------------
const windows = new Map<string, number[]>();

export async function acquireRateLimit(key: string, perMinute: number) {
  if (!perMinute || perMinute <= 0) return;
  for (;;) {
    const now = Date.now();
    const list = (windows.get(key) ?? []).filter((t) => now - t < 60_000);
    if (list.length < perMinute) {
      list.push(now);
      windows.set(key, list);
      return;
    }
    windows.set(key, list);
    await sleep(Math.max(50, 60_000 - (now - list[0]) + 10));
  }
}

function retryAfterMs(res: Response): number | undefined {
  const ra = res.headers.get("retry-after");
  if (ra) {
    const secs = Number(ra);
    if (!Number.isNaN(secs)) return secs * 1000;
    const date = Date.parse(ra);
    if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  }
  // X API style reset header (epoch seconds)
  const reset = res.headers.get("x-rate-limit-reset");
  if (reset && !Number.isNaN(Number(reset))) return Math.max(0, Number(reset) * 1000 - Date.now());
  return undefined;
}

export async function fetchWithRetry(url: string, init: RequestInit, opts: RetryOptions): Promise<Response> {
  const retries = opts.retries ?? 3;
  const base = opts.baseDelayMs ?? 800;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (opts.rateLimit) await acquireRateLimit(opts.rateLimit.key, opts.rateLimit.perMinute);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) return res;

      const retryable = res.status === 429 || res.status >= 500;
      const body = await res.text().catch(() => "");
      if (!retryable || attempt === retries) {
        throw new HttpError(`${opts.service} request failed (${res.status}): ${body.slice(0, 500)}`, res.status, body, opts.service);
      }
      const wait = Math.min(retryAfterMs(res) ?? base * 2 ** attempt, 60_000);
      await sleep(wait + Math.random() * 250);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof HttpError) throw err;
      lastErr = err;
      if (attempt === retries) break;
      await sleep(base * 2 ** attempt + Math.random() * 250);
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`${opts.service} request failed after ${retries + 1} attempts: ${msg}`);
}

/** Run async work over items with bounded concurrency. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}
