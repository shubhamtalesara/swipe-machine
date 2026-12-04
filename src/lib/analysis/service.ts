import "server-only";
import { z } from "zod";
import { getProvider, parseJsonObject } from "@/lib/ai";
import { db } from "@/lib/db/client";
import { CONTENT_TYPES, type TranscriptSegment } from "@/lib/db/types";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/http";
import { blendRelevance } from "@/lib/discovery/scoring";
import { ANALYSIS_SYSTEM, TRIAGE_SYSTEM, analysisUserMessage, triageUserMessage, type TriageInput } from "./prompts";

// ---------------------------------------------------------------------------
// Triage — AI relevance + content type for newly discovered posts
// ---------------------------------------------------------------------------
const triageSchema = z.object({
  results: z.array(
    z.object({
      id: z.coerce.string(),
      relevance: z.coerce.number(),
      content_type: z.string(),
      reason: z.string().optional().default(""),
    }),
  ),
});

export async function triagePosts(limit: number): Promise<{ processed: number; failed: number }> {
  const provider = getProvider("triage");
  if (!provider.isConfigured()) return { processed: 0, failed: 0 };
  const sql = db();
  const rows = await sql<(TriageInput & { heuristic_score: number })[]>`
    select p.id, c.handle, c.bio, p.text, p.like_count as likes, p.heuristic_score,
      (select left(t.text, 800) from transcripts t where t.post_id = p.id and t.status = 'completed' limit 1) as "transcriptExcerpt"
    from posts p left join creators c on c.id = p.creator_id
    where p.triage_status = 'pending' and p.has_video
    order by p.like_count desc limit ${limit}`;
  let processed = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i += 10) {
    const batch = rows.slice(i, i + 10);
    try {
      const res = await provider.complete({
        model: env.xaiModel(),
        json: true,
        temperature: 0,
        messages: [
          { role: "system", content: TRIAGE_SYSTEM },
          { role: "user", content: triageUserMessage(batch) },
        ],
      });
      const parsed = triageSchema.parse(parseJsonObject(res.text));
      const byId = new Map(parsed.results.map((r) => [r.id, r]));
      for (const row of batch) {
        const r = byId.get(row.id);
        if (!r) {
          await sql`update posts set triage_status = 'failed', triage_reason = 'missing from model response' where id = ${row.id}`;
          failed++;
          continue;
        }
        const ai = Math.max(0, Math.min(100, Math.round(r.relevance)));
        const ct = (CONTENT_TYPES as readonly string[]).includes(r.content_type) ? r.content_type : "other";
        await sql`
          update posts set ai_relevance = ${ai}, relevance_score = ${blendRelevance(row.heuristic_score, ai)},
            content_type = ${ct}, triage_status = 'done', triage_reason = ${r.reason.slice(0, 300)}, updated_at = now()
          where id = ${row.id}`;
        processed++;
      }
    } catch (err) {
      failed += batch.length;
      const msg = errorMessage(err).slice(0, 300);
      await sql`update posts set triage_status = 'failed', triage_reason = ${msg} where id in ${sql(batch.map((b) => b.id))}`;
    }
  }
  return { processed, failed };
}

// ---------------------------------------------------------------------------
// Creative breakdown — hook / body / CTA / scenes / angles / triggers
// ---------------------------------------------------------------------------
const text = z.string().catch("");
const analysisSchema = z.object({
  summary: text,
  content_type: z.string().catch("other"),
  hook: z.object({ text, type: text, why_it_works: text }).catch({ text: "", type: "", why_it_works: "" }),
  body: z.object({ text, summary: text }).catch({ text: "", summary: "" }),
  cta: z.object({ text, type: text }).nullable().catch(null),
  scenes: z
    .array(
      z.object({
        label: text,
        start: z.number().nullable().catch(null),
        end: z.number().nullable().catch(null),
        text,
        purpose: text,
      }),
    )
    .catch([]),
  persuasion_angles: z.array(z.object({ angle: text, evidence: text })).catch([]),
  emotional_triggers: z.array(z.object({ trigger: text, evidence: text })).catch([]),
  storytelling_structure: z.object({ framework: text, beats: z.array(z.string()).catch([]) }).catch({ framework: "", beats: [] }),
  target_audience: text,
  offer: z.string().nullable().catch(null),
  notable_techniques: z.array(z.string()).catch([]),
});

export async function analyzePost(postId: string): Promise<{ status: "completed" | "failed" | "skipped"; error?: string }> {
  const provider = getProvider("analysis");
  if (!provider.isConfigured()) return { status: "skipped", error: "XAI_API_KEY is not configured" };
  const sql = db();
  const rows = await sql<
    { transcript_id: string; text: string; segments: TranscriptSegment[] | null; post_text: string; likes: number; handle: string | null }[]
  >`
    select t.id as transcript_id, t.text, t.segments, p.text as post_text, p.like_count as likes, c.handle
    from transcripts t join posts p on p.id = t.post_id left join creators c on c.id = p.creator_id
    where t.post_id = ${postId} and t.status = 'completed'
    order by t.created_at limit 1`;
  const row = rows[0];
  if (!row) return { status: "skipped", error: "No completed transcript yet" };

  const model = env.xaiAnalysisModel();
  try {
    const res = await provider.complete({
      model,
      json: true,
      temperature: 0.2,
      messages: [
        { role: "system", content: ANALYSIS_SYSTEM },
        {
          role: "user",
          content: analysisUserMessage({
            handle: row.handle,
            postText: row.post_text,
            likes: row.likes,
            transcript: row.text,
            segments: row.segments,
          }),
        },
      ],
    });
    const result = analysisSchema.parse(parseJsonObject(res.text));
    await sql`insert into analyses (post_id, transcript_id, provider, model, status, result)
              values (${postId}, ${row.transcript_id}, ${res.provider}, ${res.model}, 'completed', ${sql.json(result as never)})`;
    if ((CONTENT_TYPES as readonly string[]).includes(result.content_type)) {
      await sql`update posts set content_type = ${result.content_type} where id = ${postId} and content_type is null`;
    }
    return { status: "completed" };
  } catch (err) {
    const msg = errorMessage(err).slice(0, 1000);
    await sql`insert into analyses (post_id, transcript_id, provider, model, status, error)
              values (${postId}, ${row.transcript_id}, ${provider.id}, ${model}, 'failed', ${msg})`;
    return { status: "failed", error: msg };
  }
}

export async function pendingAnalyses(limit: number) {
  return db()<{ post_id: string }[]>`
    select t.post_id from transcripts t join posts p on p.id = t.post_id
    where t.status = 'completed'
      and not exists (select 1 from analyses a where a.post_id = t.post_id and a.status = 'completed')
      and (select count(*) from analyses a where a.post_id = t.post_id and a.status = 'failed') < 2
    group by t.post_id, p.relevance_score, p.like_count
    order by p.relevance_score desc, p.like_count desc
    limit ${limit}`;
}
