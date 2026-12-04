import "server-only";
import { z } from "zod";
import { db } from "./client";

export const discoverySettingsSchema = z.object({
  /** Posts below this like count are not ingested. */
  minLikes: z.number().int().min(0).default(500),
  /** Default library view hides posts below this relevance (0–100). */
  minRelevance: z.number().int().min(0).max(100).default(35),
  /** Use X API recent search (needs X_BEARER_TOKEN). */
  useXApiSearch: z.boolean().default(true),
  /** Use Grok's X search tool (needs XAI_API_KEY). */
  useGrokSearch: z.boolean().default(true),
  /** Pull recent videos from followed / prioritized creators each run. */
  pullCreatorTimelines: z.boolean().default(true),
  /** Max creators pulled per run (followed/prioritized first, then top network candidates). */
  maxCreatorsPerRun: z.number().int().min(0).max(500).default(60),
  /** Re-fetch metrics for posts discovered within this many days. */
  refreshWindowDays: z.number().int().min(0).max(90).default(14),
  /** Number of distinct relevant creators that must mention a handle before it's suggested. */
  networkMentionThreshold: z.number().int().min(1).default(2),
});
export type DiscoverySettings = z.infer<typeof discoverySettingsSchema>;

export const processingSettingsSchema = z.object({
  autoTriage: z.boolean().default(true),
  autoTranscribe: z.boolean().default(true),
  autoAnalyze: z.boolean().default(true),
  triagePerRun: z.number().int().min(0).max(500).default(60),
  transcribePerRun: z.number().int().min(0).max(200).default(20),
  analyzePerRun: z.number().int().min(0).max(200).default(20),
  /** Only auto-transcribe posts with at least this relevance. */
  transcribeMinRelevance: z.number().int().min(0).max(100).default(35),
  /** Skip videos longer than this (minutes). */
  maxVideoMinutes: z.number().min(0.5).max(180).default(20),
});
export type ProcessingSettings = z.infer<typeof processingSettingsSchema>;

export const adaptationSettingsSchema = z.object({
  /**
   * Your brand adaptation prompt. Intentionally empty until you provide it.
   * Supports placeholders: {{transcript}}, {{post_text}}, {{analysis}}, {{creator}}, {{post_url}}.
   * If no {{transcript}} placeholder is present, the transcript is sent as a separate message.
   */
  prompt: z.string().nullable().default(null),
  /** Optional model override for adaptation (falls back to XAI_ADAPTATION_MODEL). */
  model: z.string().nullable().default(null),
  temperature: z.number().min(0).max(2).default(0.7),
});
export type AdaptationSettings = z.infer<typeof adaptationSettingsSchema>;

const schemas = {
  discovery: discoverySettingsSchema,
  processing: processingSettingsSchema,
  adaptation: adaptationSettingsSchema,
} as const;
type SettingsKey = keyof typeof schemas;
type SettingsValue<K extends SettingsKey> = z.infer<(typeof schemas)[K]>;

export async function getSettings<K extends SettingsKey>(key: K): Promise<SettingsValue<K>> {
  const rows = await db()<{ value: unknown }[]>`select value from settings where key = ${key}`;
  const parsed = schemas[key].safeParse(rows[0]?.value ?? {});
  return (parsed.success ? parsed.data : schemas[key].parse({})) as SettingsValue<K>;
}

export async function updateSettings<K extends SettingsKey>(key: K, patch: Partial<SettingsValue<K>>): Promise<SettingsValue<K>> {
  const current = await getSettings(key);
  const next = schemas[key].parse({ ...current, ...patch }) as SettingsValue<K>;
  await db()`
    insert into settings (key, value, updated_at) values (${key}, ${db().json(next as never)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  return next;
}

export const settingsSchemas = schemas;
export type { SettingsKey };
