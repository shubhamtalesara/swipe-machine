"use client";

import { Bookmark, BookmarkCheck, Eye, FileText, Heart, MessageCircle, Pause, Play, Repeat2, SquareArrowOutUpRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { CONTENT_TYPE_LABELS, type CreativeCardDTO } from "@/lib/db/types";
import { cn, compact, duration, timeAgo } from "@/lib/utils";
import { TranscriptDialog } from "./transcript-dialog";
import { TranscriptStatusDot } from "./status";
import { Avatar } from "./ui";

export function RelevanceScore({ value, className }: { value: number; className?: string }) {
  const tone = value >= 70 ? "text-accent border-accent/40" : value >= 40 ? "text-fg-2 border-line-strong" : "text-faint border-line";
  return (
    <span title="Direct-response relevance (0–100)" className={cn("tabular rounded border px-1.5 py-px font-mono text-[10.5px]", tone, className)}>
      {value}
    </span>
  );
}

export function CreativeCard({ item, onChange }: { item: CreativeCardDTO; onChange?: (next: CreativeCardDTO) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mode, setMode] = useState<"idle" | "preview" | "playing">("idle");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const v = item.video;
  const playable = Boolean(v?.playbackUrl);

  const startPreview = () => {
    if (!playable || mode === "playing") return;
    hoverTimer.current = setTimeout(() => {
      const el = videoRef.current;
      if (!el) return;
      el.muted = true;
      el.play().then(() => setMode("preview")).catch(() => {});
    }, 300);
  };
  const stopPreview = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    if (mode === "preview") {
      videoRef.current?.pause();
      setMode("idle");
    }
  };
  const togglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    if (mode === "playing") {
      el.pause();
      setMode("idle");
    } else {
      el.muted = false;
      if (mode !== "preview") el.currentTime = 0;
      el.play().then(() => setMode("playing")).catch(() => {});
    }
  };

  const toggleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSaving(true);
    try {
      await api(`/api/saved/${item.id}`, { method: item.saved ? "DELETE" : "PUT", json: item.saved ? undefined : {} });
      onChange?.({ ...item, saved: !item.saved });
    } finally {
      setSaving(false);
    }
  };

  const views = item.views ?? v?.viewCount ?? null;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-line bg-surface transition-colors hover:border-line-strong">
      <Link href={`/creative/${item.id}`} className="absolute inset-0 z-0" aria-label={`Open creative by @${item.creator?.handle ?? "unknown"}`} />

      {/* media */}
      <div
        className="relative z-10 aspect-[4/5] w-full overflow-hidden bg-black"
        onMouseEnter={startPreview}
        onMouseLeave={stopPreview}
      >
        {v?.thumbnailUrl && mode === "idle" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={v.thumbnailUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
        )}
        {playable && (
          <video
            ref={videoRef}
            src={v!.playbackUrl!}
            poster={v!.thumbnailUrl ?? undefined}
            preload="none"
            playsInline
            loop={mode === "preview"}
            onEnded={() => setMode("idle")}
            className={cn("absolute inset-0 h-full w-full", mode === "playing" ? "object-contain" : "object-cover", mode === "idle" && "invisible")}
          />
        )}
        <Link href={`/creative/${item.id}`} className="absolute inset-0" tabIndex={-1} aria-hidden />

        {/* overlays */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-2">
          <div className="flex gap-1">
            {item.contentType && item.contentType !== "other" && (
              <span className="rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-fg-2 backdrop-blur">
                {CONTENT_TYPE_LABELS[item.contentType] ?? item.contentType}
              </span>
            )}
          </div>
          {v?.durationMs ? (
            <span className="tabular rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10.5px] text-fg backdrop-blur">{duration(v.durationMs)}</span>
          ) : null}
        </div>

        {playable ? (
          <button
            onClick={togglePlay}
            aria-label={mode === "playing" ? "Pause" : "Play with sound"}
            className={cn(
              "absolute bottom-2.5 left-2.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/70 text-fg backdrop-blur transition-opacity hover:bg-accent hover:text-accent-fg",
              mode === "playing" ? "opacity-0 group-hover:opacity-100" : "opacity-100",
            )}
          >
            {mode === "playing" ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
          </button>
        ) : (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-2.5 left-2.5 rounded bg-black/70 px-2 py-1 text-[11px] text-fg-2 hover:text-fg"
          >
            Video not playable here · open on X
          </a>
        )}
        <div className="absolute bottom-2.5 right-2.5 flex gap-1.5">
          <button
            onClick={toggleSave}
            disabled={saving}
            aria-label={item.saved ? "Remove from swipe file" : "Save to swipe file"}
            className={cn(
              "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full backdrop-blur transition-colors",
              item.saved ? "bg-accent text-accent-fg" : "bg-black/70 text-fg hover:bg-black",
            )}
          >
            {item.saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* body */}
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-2.5 p-3">
        <div className="flex items-center gap-2">
          <Avatar src={item.creator?.profileImageUrl} alt={item.creator?.handle ?? "?"} size={22} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[12.5px] font-medium text-fg">{item.creator?.name ?? item.creator?.handle}</div>
            <div className="truncate text-[11.5px] text-muted">
              @{item.creator?.handle} · {timeAgo(item.publishedAt)}
            </div>
          </div>
          <RelevanceScore value={item.relevance} />
        </div>

        <p className="line-clamp-3 min-h-[3lh] text-[12.5px] leading-[1.45] text-fg-2">{item.text || <span className="text-faint">No caption</span>}</p>

        <div className="tabular mt-auto flex items-center gap-3 font-mono text-[11.5px] text-muted">
          <span className="flex items-center gap-1 text-fg" title={`${item.likes.toLocaleString()} likes`}>
            <Heart className="h-3.5 w-3.5 text-like" />
            {compact(item.likes)}
          </span>
          <span className="flex items-center gap-1" title={item.metricsSource === "x_embed" ? "Reposts unavailable from embed source" : `${item.reposts.toLocaleString()} reposts`}>
            <Repeat2 className="h-3.5 w-3.5" />
            {item.metricsSource === "x_embed" && !item.reposts ? "—" : compact(item.reposts)}
          </span>
          <span className="flex items-center gap-1" title={`${item.replies.toLocaleString()} replies`}>
            <MessageCircle className="h-3.5 w-3.5" />
            {compact(item.replies)}
          </span>
          <span className="flex items-center gap-1" title={views ? `${views.toLocaleString()} views` : "Views not available"}>
            <Eye className="h-3.5 w-3.5" />
            {compact(views)}
          </span>
        </div>

        <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 border-t border-line pt-2.5">
          <button
            onClick={(e) => {
              e.preventDefault();
              setTranscriptOpen(true);
            }}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-[11.5px] text-fg-2 hover:bg-surface-2 hover:text-fg"
          >
            <FileText className="h-3.5 w-3.5" />
            Transcript
          </button>
          <TranscriptStatusDot status={item.transcriptStatus} />
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="ml-auto flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[11.5px] text-muted hover:bg-surface-2 hover:text-fg"
            title="Open original post on X"
          >
            X <SquareArrowOutUpRight className="h-3 w-3" />
          </a>
        </div>
      </div>
      <TranscriptDialog postId={item.id} open={transcriptOpen} onOpenChange={setTranscriptOpen} />
    </article>
  );
}
