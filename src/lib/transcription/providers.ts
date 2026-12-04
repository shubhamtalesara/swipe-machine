import "server-only";
import { env, type TranscriptionProviderId } from "@/lib/env";
import { fetchWithRetry } from "@/lib/http";
import type { TranscriptSegment } from "@/lib/db/types";

/**
 * Speech-to-text providers. All take a public media URL (video.twimg.com mp4)
 * and return verbatim text + timestamped segments.
 *
 *  - deepgram : sends the URL directly, returns speaker diarization (recommended)
 *  - openai   : downloads the mp4 and uploads it (≤25 MB), Whisper segments
 *  - groq     : same API shape as OpenAI (whisper-large-v3), very fast/cheap
 */

export interface TranscriptionOutput {
  text: string;
  segments: TranscriptSegment[];
  language: string | null;
  speakerCount: number | null;
  model: string;
  provider: TranscriptionProviderId;
}

export class MediaUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaUnavailableError";
  }
}

export interface TranscriptionProvider {
  id: TranscriptionProviderId;
  transcribe(mediaUrl: string): Promise<TranscriptionOutput>;
}

// ---------------------------------------------------------------------------
const deepgram: TranscriptionProvider = {
  id: "deepgram",
  async transcribe(mediaUrl) {
    const key = env.deepgramApiKey();
    if (!key) throw new Error("DEEPGRAM_API_KEY is not configured");
    const model = env.transcriptionModel() ?? "nova-3";
    const qs = new URLSearchParams({
      model,
      smart_format: "true",
      punctuate: "true",
      diarize: "true",
      utterances: "true",
      detect_language: "true",
      // Keep fillers ("um", "like") so the transcript stays verbatim.
      filler_words: "true",
    });
    const res = await fetchWithRetry(
      `https://api.deepgram.com/v1/listen?${qs}`,
      {
        method: "POST",
        headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: mediaUrl }),
      },
      { service: "Deepgram", retries: 2, timeoutMs: 300_000, rateLimit: { key: "deepgram", perMinute: 60 } },
    ).catch((err) => {
      if (/REMOTE_CONTENT_ERROR|40[34]/.test(String(err?.message))) throw new MediaUnavailableError(err.message);
      throw err;
    });
    const data = (await res.json()) as {
      results?: {
        channels?: { detected_language?: string; alternatives?: { transcript?: string }[] }[];
        utterances?: { start: number; end: number; speaker?: number; transcript: string }[];
      };
    };
    const utterances = data.results?.utterances ?? [];
    const segments: TranscriptSegment[] = utterances.map((u) => ({
      start: round(u.start),
      end: round(u.end),
      speaker: u.speaker === undefined ? null : `Speaker ${u.speaker + 1}`,
      text: u.transcript.trim(),
    }));
    const speakers = new Set(utterances.map((u) => u.speaker).filter((s) => s !== undefined));
    const text = data.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? segments.map((s) => s.text).join(" ");
    return {
      text: text.trim(),
      segments,
      language: data.results?.channels?.[0]?.detected_language ?? null,
      speakerCount: speakers.size || null,
      model,
      provider: "deepgram",
    };
  },
};

// ---------------------------------------------------------------------------
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

async function downloadMedia(url: string): Promise<Blob> {
  const res = await fetch(url).catch((err) => {
    throw new MediaUnavailableError(`Could not download video: ${err.message}`);
  });
  if (!res.ok) throw new MediaUnavailableError(`Video download failed (${res.status})`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES) throw new MediaUnavailableError(`Video too large for upload (${Math.round(len / 1e6)} MB > 25 MB)`);
  const blob = await res.blob();
  if (blob.size > MAX_UPLOAD_BYTES) throw new MediaUnavailableError(`Video too large for upload (${Math.round(blob.size / 1e6)} MB > 25 MB)`);
  return blob;
}

function openAiCompatible(id: "openai" | "groq"): TranscriptionProvider {
  return {
    id,
    async transcribe(mediaUrl) {
      const key = id === "openai" ? env.openaiApiKey() : env.groqApiKey();
      if (!key) throw new Error(`${id === "openai" ? "OPENAI_API_KEY" : "GROQ_API_KEY"} is not configured`);
      const base = id === "openai" ? "https://api.openai.com/v1" : "https://api.groq.com/openai/v1";
      const model = env.transcriptionModel() ?? (id === "openai" ? "whisper-1" : "whisper-large-v3");
      const blob = await downloadMedia(mediaUrl);

      const form = new FormData();
      form.append("file", new File([blob], "video.mp4", { type: "video/mp4" }));
      form.append("model", model);
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");
      form.append("temperature", "0");

      const res = await fetchWithRetry(
        `${base}/audio/transcriptions`,
        { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form },
        { service: id === "openai" ? "OpenAI transcription" : "Groq transcription", retries: 2, timeoutMs: 300_000 },
      );
      const data = (await res.json()) as {
        text?: string;
        language?: string;
        segments?: { start: number; end: number; text: string }[];
      };
      return {
        text: (data.text ?? "").trim(),
        segments: (data.segments ?? []).map((s) => ({ start: round(s.start), end: round(s.end), speaker: null, text: s.text.trim() })),
        language: data.language ?? null,
        speakerCount: null,
        model,
        provider: id,
      };
    },
  };
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

export function getTranscriptionProvider(): TranscriptionProvider | null {
  switch (env.transcriptionProvider()) {
    case "deepgram":
      return env.deepgramApiKey() ? deepgram : null;
    case "openai":
      return env.openaiApiKey() ? openAiCompatible("openai") : null;
    case "groq":
      return env.groqApiKey() ? openAiCompatible("groq") : null;
    default:
      return null;
  }
}
