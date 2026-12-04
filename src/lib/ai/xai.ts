import "server-only";
import { env } from "@/lib/env";
import { fetchWithRetry } from "@/lib/http";
import type { CompletionRequest, CompletionResult, LLMProvider } from "./provider";
import { ProviderNotConfiguredError } from "./provider";

/**
 * xAI Grok client — official REST API (https://docs.x.ai).
 * The key is read from XAI_API_KEY on the server only.
 */

function key() {
  const k = env.xaiApiKey();
  if (!k) throw new ProviderNotConfiguredError("Grok (xAI)", "XAI_API_KEY");
  return k;
}

const limiter = () => ({ key: "xai", perMinute: env.xaiRpm() });

export const xaiProvider: LLMProvider = {
  id: "xai",
  isConfigured: () => Boolean(env.xaiApiKey()),
  defaultModel: () => env.xaiModel(),
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const model = req.model ?? env.xaiModel();
    const body: Record<string, unknown> = {
      model,
      messages: req.messages,
      temperature: req.temperature ?? 0.2,
    };
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    if (req.json) body.response_format = { type: "json_object" };

    const res = await fetchWithRetry(
      `${env.xaiBaseUrl()}/chat/completions`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { service: "xAI", retries: 3, timeoutMs: 180_000, rateLimit: limiter() },
    );
    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("xAI returned an empty response");
    return {
      text,
      model: data.model ?? model,
      provider: "xai",
      usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
    };
  },
};

export interface XSearchOptions {
  prompt: string;
  model?: string;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;
  allowedHandles?: string[]; // max 10
  excludedHandles?: string[]; // max 10
}

/**
 * Grok agentic search over X (Responses API + `x_search` tool).
 * Returns the raw response JSON and the concatenated text; callers extract
 * post URLs and then hydrate them through the X data layer — engagement
 * numbers reported by the model are never trusted directly.
 */
export async function grokXSearch(opts: XSearchOptions): Promise<{ text: string; raw: unknown; model: string }> {
  const tool: Record<string, unknown> = { type: "x_search" };
  if (opts.fromDate) tool.from_date = opts.fromDate;
  if (opts.toDate) tool.to_date = opts.toDate;
  if (opts.allowedHandles?.length) tool.allowed_x_handles = opts.allowedHandles.slice(0, 10);
  else if (opts.excludedHandles?.length) tool.excluded_x_handles = opts.excludedHandles.slice(0, 10);

  const model = opts.model ?? env.xaiSearchModel();
  const res = await fetchWithRetry(
    `${env.xaiBaseUrl()}/responses`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: [{ role: "user", content: opts.prompt }],
        tools: [tool],
      }),
    },
    { service: "xAI x_search", retries: 2, timeoutMs: 240_000, rateLimit: limiter() },
  );
  const raw = (await res.json()) as {
    output_text?: string;
    output?: { type?: string; content?: { type?: string; text?: string }[] }[];
    model?: string;
  };
  const text =
    raw.output_text ??
    (raw.output ?? [])
      .flatMap((o) => o.content ?? [])
      .map((c) => c.text ?? "")
      .join("\n");
  return { text, raw, model: raw.model ?? model };
}
