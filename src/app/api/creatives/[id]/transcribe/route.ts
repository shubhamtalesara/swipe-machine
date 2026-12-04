import { ApiError, handler } from "@/lib/api";
import { db } from "@/lib/db/client";
import { mapTranscript } from "@/lib/db/posts";
import { transcribe } from "@/lib/transcription/service";
import { getTranscriptionProvider } from "@/lib/transcription/providers";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

/** Transcribe (or re-transcribe) every video on a post. */
export const POST = handler<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  if (!getTranscriptionProvider())
    throw new ApiError(503, "No transcription provider configured. Set DEEPGRAM_API_KEY, OPENAI_API_KEY or GROQ_API_KEY.", "provider_not_configured");
  const rows = await db()<{ id: string }[]>`select id from transcripts where post_id = ${id} order by created_at`;
  if (!rows.length) throw new ApiError(404, "This post has no video to transcribe");
  // Manual runs override the auto-transcription length limit.
  for (const r of rows) await transcribe(r.id, { force: true });
  const out = await db()`select * from transcripts where post_id = ${id} order by created_at`;
  return { transcripts: out.map(mapTranscript) };
});
