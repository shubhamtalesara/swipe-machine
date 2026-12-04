import "server-only";
import type { LLMProvider } from "./provider";
import { xaiProvider } from "./xai";

/**
 * Provider registry. To add a model vendor, implement LLMProvider and add it
 * here; services pick a provider by task via AI_PROVIDER_<TASK> env vars
 * (defaults to "xai").
 */
const providers: Record<string, LLMProvider> = {
  xai: xaiProvider,
};

export type AiTask = "analysis" | "adaptation" | "triage";

export function getProvider(task: AiTask): LLMProvider {
  const id = process.env[`AI_PROVIDER_${task.toUpperCase()}`] ?? "xai";
  const p = providers[id];
  if (!p) throw new Error(`Unknown AI provider "${id}" for ${task}`);
  return p;
}

export { parseJsonObject, ProviderNotConfiguredError } from "./provider";
export type { ChatMessage, LLMProvider } from "./provider";
