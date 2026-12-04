"use client";

import { AlertCircle, Clock, Mic } from "lucide-react";
import { useState } from "react";
import { formatTimestamp } from "@/lib/analysis/prompts";
import { api } from "@/lib/client/api";
import type { TranscriptDTO } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { TranscriptStatusBadge } from "./status";
import { Button, CopyButton } from "./ui";

const STATUS_TEXT: Record<string, string> = {
  pending: "Queued — this video will be transcribed on the next processing run.",
  processing: "Transcription in progress…",
  failed: "Transcription failed.",
  unavailable: "The video could not be accessed for transcription.",
  no_speech: "No spoken words were detected in this video.",
};

export function transcriptPlainText(t: TranscriptDTO, withTimestamps: boolean) {
  if (!withTimestamps || !t.segments?.length) return t.text ?? "";
  return t.segments
    .map((s) => `[${formatTimestamp(s.start)}]${s.speaker && (t.speakerCount ?? 0) > 1 ? ` ${s.speaker}:` : ""} ${s.text}`)
    .join("\n");
}

export function TranscriptView({
  postId,
  transcripts,
  onUpdated,
  dense,
}: {
  postId: string;
  transcripts: TranscriptDTO[];
  onUpdated?: (t: TranscriptDTO[]) => void;
  dense?: boolean;
}) {
  const [showTs, setShowTs] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ transcripts: TranscriptDTO[] }>(`/api/creatives/${postId}/transcribe`, { method: "POST" });
      onUpdated?.(r.transcripts);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!transcripts.length) {
    return <p className="text-[13px] text-muted">This post has no video with audio to transcribe.</p>;
  }

  return (
    <div className="space-y-6">
      {transcripts.map((t, i) => {
        const multiSpeaker = (t.speakerCount ?? 0) > 1;
        return (
          <section key={t.id}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {transcripts.length > 1 && <span className="label">Video {i + 1}</span>}
              <TranscriptStatusBadge status={t.status} />
              {t.status === "completed" && (
                <span className="font-mono text-[11px] text-muted">
                  {t.provider}/{t.model}
                  {t.language ? ` · ${t.language}` : ""}
                  {multiSpeaker ? ` · ${t.speakerCount} speakers` : ""}
                </span>
              )}
              <div className="ml-auto flex items-center gap-1.5">
                {t.status === "completed" && t.segments?.length ? (
                  <Button size="sm" variant="ghost" onClick={() => setShowTs((s) => !s)}>
                    <Clock className="h-3.5 w-3.5" />
                    {showTs ? "Hide" : "Show"} timestamps
                  </Button>
                ) : null}
                {t.status === "completed" && <CopyButton text={transcriptPlainText(t, showTs)} label="Copy transcript" />}
                {t.status !== "completed" && t.status !== "processing" && (
                  <Button size="sm" variant="outline" onClick={run} loading={busy}>
                    <Mic className="h-3.5 w-3.5" />
                    {t.status === "pending" ? "Transcribe now" : "Retry"}
                  </Button>
                )}
                {t.status === "completed" && !dense && (
                  <Button size="sm" variant="ghost" onClick={run} loading={busy} title="Re-run transcription">
                    Re-run
                  </Button>
                )}
              </div>
            </div>

            {t.status === "completed" ? (
              t.segments?.length && showTs ? (
                <ol className={cn("space-y-2.5", dense && "max-h-[55vh] overflow-y-auto pr-2")}>
                  {t.segments.map((s, j) => (
                    <li key={j} className="grid grid-cols-[52px_1fr] gap-3">
                      <span className="tabular pt-0.5 font-mono text-[11px] text-faint">{formatTimestamp(s.start)}</span>
                      <p className="text-[14px] leading-relaxed text-fg">
                        {multiSpeaker && s.speaker && <span className="mr-1.5 font-mono text-[11px] text-ai">{s.speaker}</span>}
                        {s.text}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={cn("whitespace-pre-wrap text-[14px] leading-relaxed text-fg", dense && "max-h-[55vh] overflow-y-auto pr-2")}>{t.text}</p>
              )
            ) : (
              <div className="flex items-start gap-2 rounded-md border border-line bg-surface-2 p-3 text-[13px] text-fg-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <p>{STATUS_TEXT[t.status]}</p>
                  {t.error && <p className="mt-1 text-[12px] text-muted">{t.error}</p>}
                  {t.attempts > 0 && <p className="mt-1 font-mono text-[11px] text-faint">attempts: {t.attempts}</p>}
                </div>
              </div>
            )}
          </section>
        );
      })}
      {err && <p className="text-[12.5px] text-bad">{err}</p>}
    </div>
  );
}
