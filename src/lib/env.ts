import "server-only";

/**
 * Central, server-only view of configuration. Every integration reads its
 * secrets from here so nothing secret can be bundled into client code.
 */

/** API keys you can paste in Settings instead of setting environment variables. */
export const STORABLE_KEYS = ["XAI_API_KEY", "DEEPGRAM_API_KEY", "X_BEARER_TOKEN", "OPENAI_API_KEY", "GROQ_API_KEY"] as const;
export type StorableKey = (typeof STORABLE_KEYS)[number];

// Filled from the database by lib/runtime.ts on every request (server-only, never sent to the browser).
let storedKeys: Partial<Record<StorableKey, string>> = {};
export function setStoredKeys(keys: Partial<Record<StorableKey, string>>) {
  storedKeys = keys;
}

function str(name: string): string | undefined {
  const v = process.env[name];
  if (v && v.trim() !== "") return v.trim();
  const s = storedKeys[name as StorableKey];
  return s && s.trim() !== "" ? s.trim() : undefined;
}

/** Where a key comes from: environment variable, saved in Settings, or missing. */
export function keySource(name: StorableKey): "env" | "settings" | null {
  if (process.env[name]?.trim()) return "env";
  if (storedKeys[name]?.trim()) return "settings";
  return null;
}

function bool(name: string, fallback: boolean): boolean {
  const v = str(name);
  if (v === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export type TranscriptionProviderId = "deepgram" | "openai" | "groq";

export const env = {
  databaseUrl: () => str("DATABASE_URL") ?? str("POSTGRES_URL"),

  // X / Twitter
  xBearerToken: () => str("X_BEARER_TOKEN"),
  /** Public embed (syndication) endpoint used by X's own embedded-post widget.
   *  Used only to hydrate individual posts when no X API token is configured. */
  xEmbedFallback: () => bool("X_EMBED_FALLBACK", !str("X_BEARER_TOKEN")),
  xSearchMaxPages: () => Number(str("X_SEARCH_MAX_PAGES") ?? 2),

  // xAI / Grok
  xaiApiKey: () => str("XAI_API_KEY"),
  xaiBaseUrl: () => str("XAI_BASE_URL") ?? "https://api.x.ai/v1",
  xaiModel: () => str("XAI_MODEL") ?? "grok-4",
  xaiAnalysisModel: () => str("XAI_ANALYSIS_MODEL") ?? str("XAI_MODEL") ?? "grok-4",
  xaiAdaptationModel: () => str("XAI_ADAPTATION_MODEL") ?? str("XAI_MODEL") ?? "grok-4",
  xaiSearchModel: () => str("XAI_SEARCH_MODEL") ?? str("XAI_MODEL") ?? "grok-4",
  /** Max Grok requests per minute from this process. */
  xaiRpm: () => Number(str("XAI_REQUESTS_PER_MINUTE") ?? 30),

  // Transcription
  transcriptionProvider: (): TranscriptionProviderId | undefined => {
    const explicit = str("TRANSCRIPTION_PROVIDER") as TranscriptionProviderId | undefined;
    if (explicit) return explicit;
    if (str("DEEPGRAM_API_KEY")) return "deepgram";
    if (str("OPENAI_API_KEY")) return "openai";
    if (str("GROQ_API_KEY")) return "groq";
    return undefined;
  },
  transcriptionModel: () => str("TRANSCRIPTION_MODEL"),
  deepgramApiKey: () => str("DEEPGRAM_API_KEY"),
  openaiApiKey: () => str("OPENAI_API_KEY"),
  groqApiKey: () => str("GROQ_API_KEY"),

  // Auth / ops
  appPassword: () => str("APP_PASSWORD"),
  cronSecret: () => str("CRON_SECRET"),
};

/** Non-secret summary of which integrations are live — safe to send to the UI. */
export function integrationStatus() {
  const tp = env.transcriptionProvider();
  const tpKey =
    tp === "deepgram" ? env.deepgramApiKey() : tp === "openai" ? env.openaiApiKey() : tp === "groq" ? env.groqApiKey() : undefined;
  return {
    database: Boolean(env.databaseUrl()),
    xApi: Boolean(env.xBearerToken()),
    xEmbedFallback: env.xEmbedFallback(),
    grok: Boolean(env.xaiApiKey()),
    grokModels: {
      default: env.xaiModel(),
      analysis: env.xaiAnalysisModel(),
      adaptation: env.xaiAdaptationModel(),
      search: env.xaiSearchModel(),
    },
    transcription: tp && tpKey ? tp : null,
    auth: Boolean(env.appPassword()),
    keys: Object.fromEntries(STORABLE_KEYS.map((k) => [k, keySource(k)])) as Record<StorableKey, "env" | "settings" | null>,
    cronSecret: Boolean(env.cronSecret()),
  };
}
export type IntegrationStatus = ReturnType<typeof integrationStatus>;
