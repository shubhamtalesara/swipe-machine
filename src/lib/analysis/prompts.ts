/** Prompts for Grok-powered triage and creative breakdowns. Pure — no I/O. */

import { CONTENT_TYPES } from "@/lib/db/types";
import type { TranscriptSegment } from "@/lib/db/types";

export const TRIAGE_SYSTEM = `You are a senior direct-response creative strategist screening X (Twitter) posts for a DTC e-commerce swipe file.
For each post decide how useful it is as a reference for direct-response video creative (ads, UGC, VSLs, founder ads, hooks, scripts, angles, creative breakdowns).
Score "relevance" 0-100:
 90-100: an actual DR video ad / UGC ad / VSL / creative breakdown with a clear hook, angle or script worth studying
 60-89 : strongly related DTC ad creative content (case study, creative strategy with a video example)
 30-59 : loosely related marketing content
 0-29  : not about DR creative (generic advice, motivation, memes, politics, crypto, unrelated video)
content_type must be one of: ${CONTENT_TYPES.join(", ")}.
Respond with ONLY JSON: {"results":[{"id":"<post id>","relevance":<int>,"content_type":"<type>","reason":"<max 20 words>"}]}`;

export interface TriageInput {
  id: string;
  handle: string;
  bio: string | null;
  text: string;
  likes: number;
  transcriptExcerpt: string | null;
}

export function triageUserMessage(items: TriageInput[]) {
  return JSON.stringify(
    items.map((i) => ({
      id: i.id,
      author: `@${i.handle}`,
      author_bio: i.bio?.slice(0, 200) ?? null,
      likes: i.likes,
      post_text: i.text.slice(0, 1200),
      video_transcript_excerpt: i.transcriptExcerpt?.slice(0, 800) ?? null,
    })),
  );
}

export const ANALYSIS_SYSTEM = `You are an elite direct-response copywriter and creative strategist for DTC e-commerce brands.
You break down video ad scripts so a creative team can study and re-use the underlying structure.
Rules:
- Quote the ORIGINAL words from the transcript verbatim when asked for text (hook.text, body.text, cta.text, scenes[].text). Never paraphrase inside those fields.
- Your own interpretation goes only in the explanatory fields.
- If something is absent (e.g. no CTA), use null or an empty array — do not invent.
- Scene start/end are seconds, taken from the timestamped transcript when available, else null.
Respond with ONLY a JSON object with exactly these keys:
{
 "summary": "<2-3 sentence summary of the creative>",
 "content_type": "<one of: ${CONTENT_TYPES.join(", ")}>",
 "hook": {"text": "<verbatim opening line(s)>", "type": "<e.g. question, bold claim, pattern interrupt, callout, demonstration, social proof, curiosity gap>", "why_it_works": "<1-2 sentences>"},
 "body": {"text": "<verbatim body>", "summary": "<what the body does>"},
 "cta": {"text": "<verbatim CTA>", "type": "<e.g. shop now, limited offer, link in bio, soft CTA>"} | null,
 "scenes": [{"label": "<Hook|Problem|Agitation|Solution|Demo|Proof|Offer|CTA|...>", "start": <number|null>, "end": <number|null>, "text": "<verbatim>", "purpose": "<why this beat exists>"}],
 "persuasion_angles": [{"angle": "<e.g. us-vs-them, enemy, mechanism, risk reversal, authority>", "evidence": "<short quote>"}],
 "emotional_triggers": [{"trigger": "<e.g. insecurity, FOMO, relief, pride, curiosity>", "evidence": "<short quote>"}],
 "storytelling_structure": {"framework": "<e.g. PAS, AIDA, Before-After-Bridge, founder story, testimonial, listicle, us-vs-them>", "beats": ["<beat 1>", "..."]},
 "target_audience": "<who this is for>",
 "offer": "<the offer, if stated>" | null,
 "notable_techniques": ["<editing / delivery / copy techniques worth stealing>"]
}`;

export function formatTimestamp(sec: number | null): string {
  if (sec === null || Number.isNaN(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function transcriptForPrompt(text: string, segments: TranscriptSegment[] | null): string {
  if (!segments?.length) return text;
  return segments
    .map((s) => `[${formatTimestamp(s.start)}-${formatTimestamp(s.end)}]${s.speaker ? ` ${s.speaker}:` : ""} ${s.text}`)
    .join("\n");
}

export function analysisUserMessage(input: {
  handle: string | null;
  postText: string;
  likes: number;
  transcript: string;
  segments: TranscriptSegment[] | null;
}) {
  return `POST by @${input.handle ?? "unknown"} (${input.likes} likes):
"""${input.postText}"""

VIDEO TRANSCRIPT (verbatim, timestamped):
"""
${transcriptForPrompt(input.transcript, input.segments)}
"""`;
}
