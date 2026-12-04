"use client";

import type { TranscriptStatus } from "@/lib/db/types";
import { Badge } from "./ui";

const MAP: Record<TranscriptStatus, { label: string; tone: "default" | "accent" | "ai" | "ok" | "warn" | "bad" }> = {
  pending: { label: "Queued", tone: "default" },
  processing: { label: "Transcribing", tone: "warn" },
  completed: { label: "Transcribed", tone: "ok" },
  failed: { label: "Failed", tone: "bad" },
  unavailable: { label: "Unavailable", tone: "bad" },
  no_speech: { label: "No speech", tone: "default" },
};

export function TranscriptStatusBadge({ status, compactMode }: { status: TranscriptStatus | null; compactMode?: boolean }) {
  if (!status) return compactMode ? null : <Badge>No video</Badge>;
  const m = MAP[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

const DOT: Record<TranscriptStatus, string> = {
  pending: "bg-faint",
  processing: "bg-warn",
  completed: "bg-ok",
  failed: "bg-bad",
  unavailable: "bg-bad",
  no_speech: "bg-muted",
};

/** Compact status for dense cards: colored dot + label text (never color alone). */
export function TranscriptStatusDot({ status }: { status: TranscriptStatus | null }) {
  if (!status) return null;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted" title={`Transcript: ${MAP[status].label}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[status]}`} />
      <span className="truncate">{MAP[status].label}</span>
    </span>
  );
}
