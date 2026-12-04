import "server-only";
import { db } from "@/lib/db/client";
import { getSettings } from "@/lib/db/settings";
import { errorMessage } from "@/lib/http";
import { ingestPost } from "@/lib/discovery/ingest";
import { hydratePosts, hydrationAvailable } from "@/lib/x/hydrate";
import { getTranscriptionProvider, MediaUnavailableError } from "./providers";

export const MAX_TRANSCRIBE_ATTEMPTS = 3;

interface Row {
  id: string;
  post_id: string;
  status: string;
  attempts: number;
  audio_url: string | null;
  duration_ms: number | null;
  media_key: string;
}

async function load(transcriptId: string): Promise<Row | null> {
  const rows = await db()<Row[]>`
    select t.id, t.post_id, t.status, t.attempts, v.audio_url, v.duration_ms, v.media_key
    from transcripts t join videos v on v.id = t.video_id where t.id = ${transcriptId}`;
  return rows[0] ?? null;
}

async function setStatus(id: string, status: string, fields: { error?: string | null } = {}) {
  await db()`update transcripts set status = ${status}, error = ${fields.error ?? null}, updated_at = now() where id = ${id}`;
}

/** Re-fetch the post from X to get fresh media URLs (they occasionally rotate). */
async function refreshMedia(postId: string, mediaKey: string): Promise<string | null> {
  if (!hydrationAvailable()) return null;
  const posts = await hydratePosts([postId]);
  const p = posts.find((x) => x.id === postId);
  if (!p) return null;
  await ingestPost(p, { source: "refresh", force: true, minLikes: 0 });
  const rows = await db()<{ audio_url: string | null }[]>`select audio_url from videos where media_key = ${mediaKey}`;
  return rows[0]?.audio_url ?? null;
}

/**
 * Transcribe one video. Never throws for expected failures — the outcome is
 * always written to the transcript row so the UI can show a clear status.
 */
export async function transcribe(transcriptId: string, opts: { force?: boolean } = {}) {
  const provider = getTranscriptionProvider();
  const row = await load(transcriptId);
  if (!row) throw new Error("Transcript not found");
  if (!provider) {
    await setStatus(row.id, "pending", { error: "No transcription provider configured (set DEEPGRAM_API_KEY, OPENAI_API_KEY or GROQ_API_KEY)" });
    return "not_configured";
  }
  if (row.status === "completed" && !opts.force) return "completed";

  const settings = await getSettings("processing");
  if (!opts.force && row.duration_ms && row.duration_ms > settings.maxVideoMinutes * 60_000) {
    await setStatus(row.id, "unavailable", {
      error: `Video is ${Math.round(row.duration_ms / 60_000)} min, above the ${settings.maxVideoMinutes} min auto-transcription limit. Transcribe manually to override.`,
    });
    return "unavailable";
  }

  await db()`update transcripts set status = 'processing', attempts = attempts + 1, started_at = now(), error = null,
             updated_at = now() where id = ${row.id}`;

  let url = row.audio_url;
  try {
    if (!url) url = await refreshMedia(row.post_id, row.media_key);
    if (!url) throw new MediaUnavailableError("No downloadable video source is available for this post");
    let out;
    try {
      out = await provider.transcribe(url);
    } catch (err) {
      if (!(err instanceof MediaUnavailableError)) throw err;
      const fresh = await refreshMedia(row.post_id, row.media_key);
      if (!fresh || fresh === url) throw err;
      out = await provider.transcribe(fresh);
    }
    if (!out.text.trim()) {
      await db()`update transcripts set status = 'no_speech', provider = ${out.provider}, model = ${out.model},
                 text = '', segments = ${db().json([])}, error = 'No speech detected in this video',
                 completed_at = now(), updated_at = now() where id = ${row.id}`;
      return "no_speech";
    }
    await db()`
      update transcripts set status = 'completed', provider = ${out.provider}, model = ${out.model},
        language = ${out.language}, text = ${out.text}, segments = ${db().json(out.segments as never)},
        speaker_count = ${out.speakerCount}, error = null, completed_at = now(), updated_at = now()
      where id = ${row.id}`;
    return "completed";
  } catch (err) {
    const unavailable = err instanceof MediaUnavailableError;
    await setStatus(row.id, unavailable ? "unavailable" : "failed", { error: errorMessage(err).slice(0, 1000) });
    return unavailable ? "unavailable" : "failed";
  }
}

/** Pick the next transcripts to process: most relevant + most liked first. */
export async function pendingTranscripts(limit: number, minRelevance: number) {
  return db()<{ id: string }[]>`
    select t.id from transcripts t
    join posts p on p.id = t.post_id
    left join creators c on c.id = p.creator_id
    where (t.status = 'pending' or (t.status = 'failed' and t.attempts < ${MAX_TRANSCRIBE_ATTEMPTS})
           or (t.status = 'processing' and t.updated_at < now() - interval '15 minutes'))
      and p.is_hidden = false and coalesce(c.is_excluded, false) = false
      and p.relevance_score >= ${minRelevance}
    order by p.relevance_score desc, p.like_count desc
    limit ${limit}`;
}
