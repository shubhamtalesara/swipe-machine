/**
 * Model-agnostic interface for text generation. Grok (xAI) is the default
 * implementation; additional providers can be registered in ./index.ts
 * without touching the analysis / adaptation services.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Ask the model for a single JSON object. */
  json?: boolean;
}

export interface CompletionResult {
  text: string;
  model: string;
  provider: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface LLMProvider {
  id: string;
  isConfigured(): boolean;
  defaultModel(): string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: string, envVar: string) {
    super(`${provider} is not configured. Set ${envVar} in the server environment.`);
    this.name = "ProviderNotConfiguredError";
  }
}

/** Parse a JSON object from model output, tolerating ```json fences and leading prose. */
export function parseJsonObject<T = unknown>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1)) as T;
    throw new Error("Model did not return valid JSON");
  }
}
