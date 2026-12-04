import "server-only";
import { getProvider } from "@/lib/ai";
import { db } from "@/lib/db/client";
import { mapAdaptation } from "@/lib/db/posts";
import { getSettings } from "@/lib/db/settings";
import type { AdaptationDTO } from "@/lib/db/types";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/http";
import { buildAdaptationMessages, hashPrompt } from "./template";

export class AdaptationNotConfiguredError extends Error {
  constructor() {
    super("Brand adaptation prompt not configured yet. Add it in Settings → Brand adaptation.");
    this.name = "AdaptationNotConfiguredError";
  }
}

export async function adaptationReadiness() {
  const s = await getSettings("adaptation");
  return {
    promptConfigured: Boolean(s.prompt?.trim()),
    grokConfigured: getProvider("adaptation").isConfigured(),
    model: s.model ?? env.xaiAdaptationModel(),
  };
}

/** Send the original transcript + your brand prompt to Grok; store the result. */
export async function adaptScript(postId: string, transcriptId?: string): Promise<AdaptationDTO> {
  const settings = await getSettings("adaptation");
  if (!settings.prompt?.trim()) throw new AdaptationNotConfiguredError();
  const provider = getProvider("adaptation");
  if (!provider.isConfigured()) throw new Error("XAI_API_KEY is not configured");

  const sql = db();
  const rows = await sql<
    { transcript_id: string; text: string; post_text: string; url: string; handle: string | null; analysis: unknown }[]
  >`
    select t.id as transcript_id, t.text, p.text as post_text, p.url, c.handle,
      (select a.result from analyses a where a.post_id = p.id and a.status = 'completed' order by a.created_at desc limit 1) as analysis
    from transcripts t join posts p on p.id = t.post_id left join creators c on c.id = p.creator_id
    where t.post_id = ${postId} and t.status = 'completed' ${transcriptId ? sql`and t.id = ${transcriptId}` : sql``}
    order by t.created_at limit 1`;
  const row = rows[0];
  if (!row) throw new Error("This creative has no completed transcript to adapt yet");

  const model = settings.model ?? env.xaiAdaptationModel();
  const messages = buildAdaptationMessages(settings.prompt, {
    transcript: row.text,
    post_text: row.post_text,
    analysis: row.analysis ? JSON.stringify(row.analysis, null, 2) : "",
    creator: row.handle ? `@${row.handle}` : "",
    post_url: row.url,
  });
  const promptHash = await hashPrompt(settings.prompt);

  try {
    const res = await provider.complete({ model, messages, temperature: settings.temperature });
    const [saved] = await sql`
      insert into adaptations (post_id, transcript_id, provider, model, prompt_hash, source_text, adapted_text, status)
      values (${postId}, ${row.transcript_id}, ${res.provider}, ${res.model}, ${promptHash}, ${row.text}, ${res.text.trim()}, 'completed')
      returning *`;
    return mapAdaptation(saved);
  } catch (err) {
    const [saved] = await sql`
      insert into adaptations (post_id, transcript_id, provider, model, prompt_hash, source_text, status, error)
      values (${postId}, ${row.transcript_id}, ${provider.id}, ${model}, ${promptHash}, ${row.text}, 'failed', ${errorMessage(err).slice(0, 1000)})
      returning *`;
    return mapAdaptation(saved);
  }
}

export async function updateAdaptation(id: string, patch: { editedText?: string | null; title?: string | null }) {
  const sql = db();
  const [row] = await sql`
    update adaptations set
      edited_text = ${patch.editedText === undefined ? sql`edited_text` : patch.editedText},
      title = ${patch.title === undefined ? sql`title` : patch.title},
      updated_at = now()
    where id = ${id} returning *`;
  return row ? mapAdaptation(row) : null;
}

export async function deleteAdaptation(id: string) {
  await db()`delete from adaptations where id = ${id}`;
}

export async function listAdaptations() {
  return db()`
    select a.id, a.post_id, a.title, a.adapted_text, a.edited_text, a.created_at, a.updated_at, a.status,
      c.handle, v.thumbnail_url
    from adaptations a join posts p on p.id = a.post_id
    left join creators c on c.id = p.creator_id
    left join lateral (select thumbnail_url from videos where post_id = p.id order by position limit 1) v on true
    where a.status = 'completed'
    order by a.updated_at desc limit 200`;
}
