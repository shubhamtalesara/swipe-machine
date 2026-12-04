"use client";

import { ArrowLeft, Bookmark, BookmarkCheck, EyeOff, SquareArrowOutUpRight } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import { CONTENT_TYPE_LABELS, type CreativeDetailDTO } from "@/lib/db/types";
import { compact, dateTime, shortDate, timeAgo } from "@/lib/utils";
import { AdaptPanel } from "./adapt-panel";
import { AnalysisPanel } from "./analysis-panel";
import { RelevanceScore } from "./creative-card";
import { EngagementChart } from "./engagement-chart";
import { useMeta } from "./meta-context";
import { NotesPanel } from "./notes-panel";
import { TranscriptStatusBadge } from "./status";
import { TranscriptView } from "./transcript-view";
import { Avatar, Badge, Button, Empty, Spinner, Tabs } from "./ui";

type Tab = "transcript" | "breakdown" | "adapt" | "notes";

const SOURCE_LABELS: Record<string, string> = {
  x_api_search: "X API keyword search",
  x_api_creator: "X API creator pull",
  grok_x_search: "Grok X search",
  manual: "Added manually",
};

export function CreativeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: item, error, loading, setData } = useApi<CreativeDetailDTO>(`/api/creatives/${id}`);
  const { data: settings } = useApi<{ adaptation: { prompt: string | null }; integrations: { grok: boolean } }>("/api/settings");
  const { meta } = useMeta();
  const [tab, setTab] = useState<Tab>("transcript");
  const [videoIdx, setVideoIdx] = useState(0);

  if (loading && !item)
    return (
      <div className="flex justify-center py-32">
        <Spinner />
      </div>
    );
  if (error || !item)
    return (
      <div className="p-8">
        <Empty title="Creative not found">{error?.message}</Empty>
      </div>
    );

  const patch = (p: Partial<CreativeDetailDTO>) => setData({ ...item, ...p });
  const video = item.videos[videoIdx] ?? null;
  const views = item.views ?? video?.viewCount ?? null;
  const grokReady = settings?.integrations.grok ?? meta?.integrations.grok ?? false;

  const toggleSave = async () => {
    if (item.saved) {
      await api(`/api/saved/${item.id}`, { method: "DELETE" });
      patch({ saved: false, savedInfo: null });
    } else {
      await api(`/api/saved/${item.id}`, { method: "PUT", json: {} });
      patch({ saved: true, savedInfo: { notes: null, tags: [], collectionIds: [], savedAt: new Date().toISOString() } });
    }
  };

  const metrics: [string, string, string?][] = [
    ["Likes", compact(item.likes), item.likes.toLocaleString()],
    ["Reposts", item.metricsSource === "x_embed" && !item.reposts ? "—" : compact(item.reposts)],
    ["Replies", compact(item.replies)],
    ["Quotes", item.metricsSource === "x_embed" && !item.quotes ? "—" : compact(item.quotes)],
    ["Views", compact(views), views?.toLocaleString()],
    ["Bookmarks", compact(item.bookmarks)],
  ];

  return (
    <div className="mx-auto max-w-[1500px] px-5 py-5">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href="/" className="flex items-center gap-1.5 text-[12.5px] text-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" />
          Library
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await api(`/api/creatives/${item.id}`, { method: "PATCH", json: { hidden: true } });
              history.back();
            }}
            title="Hide from library (not relevant)"
          >
            <EyeOff className="h-3.5 w-3.5" />
            Hide
          </Button>
          <a href={item.url} target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm">
              <SquareArrowOutUpRight className="h-3.5 w-3.5" />
              Open on X
            </Button>
          </a>
          <Button variant={item.saved ? "primary" : "outline"} size="sm" onClick={toggleSave}>
            {item.saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            {item.saved ? "Saved" : "Save"}
          </Button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(340px,420px)_1fr]">
        {/* ------------- original creative ------------- */}
        <div className="space-y-5 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:self-start lg:overflow-y-auto lg:pr-1">
          <div className="overflow-hidden rounded-lg border border-line bg-black">
            {video?.playbackUrl ? (
              <video
                key={video.id}
                src={video.playbackUrl}
                poster={video.thumbnailUrl ?? undefined}
                controls
                playsInline
                preload="metadata"
                className="max-h-[68vh] w-full bg-black"
              />
            ) : video?.thumbnailUrl ? (
              <a href={item.url} target="_blank" rel="noreferrer" className="relative block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={video.thumbnailUrl} alt="" className="w-full" referrerPolicy="no-referrer" />
                <span className="absolute inset-x-0 bottom-0 bg-black/70 p-2 text-center text-[12px] text-fg-2">
                  No playable source available — watch on X
                </span>
              </a>
            ) : (
              <div className="p-10 text-center text-[12.5px] text-muted">No video attached</div>
            )}
          </div>
          {item.videos.length > 1 && (
            <div className="flex gap-1.5">
              {item.videos.map((v, i) => (
                <Button key={v.id} size="sm" variant={i === videoIdx ? "secondary" : "ghost"} onClick={() => setVideoIdx(i)}>
                  Video {i + 1}
                </Button>
              ))}
            </div>
          )}

          <div className="flex items-start gap-3">
            <Avatar src={item.creator?.profileImageUrl} alt={item.creator?.handle ?? "?"} size={38} />
            <div className="min-w-0 flex-1">
              <Link href={`/creators/${item.creator?.handle}`} className="block truncate text-[14px] font-medium hover:text-accent">
                {item.creator?.name ?? item.creator?.handle}
              </Link>
              <div className="text-[12px] text-muted">
                @{item.creator?.handle}
                {item.creator?.followers ? ` · ${compact(item.creator.followers)} followers` : ""}
              </div>
              {item.creatorBio && <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-muted">{item.creatorBio}</p>}
            </div>
          </div>

          <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-fg">{item.text}</p>

          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line">
            {metrics.map(([k, v, title]) => (
              <div key={k} className="bg-surface px-3 py-2.5" title={title}>
                <div className="label">{k}</div>
                <div className="tabular mt-0.5 font-mono text-[17px] text-fg">{v}</div>
              </div>
            ))}
          </div>
          {item.metricsSource === "x_embed" && (
            <p className="text-[11.5px] leading-snug text-muted">
              Metrics from X&apos;s public embed endpoint — reposts, quotes and views aren&apos;t available without an X API token.
            </p>
          )}

          <div className="rounded-lg border border-line p-3">
            <EngagementChart snapshots={item.snapshots} />
          </div>

          <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
            <dt className="text-muted">Published</dt>
            <dd className="text-fg-2">{dateTime(item.publishedAt)}</dd>
            <dt className="text-muted">Discovered</dt>
            <dd className="text-fg-2">
              {shortDate(item.discoveredAt)} <span className="text-faint">({timeAgo(item.discoveredAt)})</span>
            </dd>
            <dt className="text-muted">Metrics updated</dt>
            <dd className="text-fg-2">{timeAgo(item.lastRefreshedAt)}</dd>
            <dt className="text-muted">Found via</dt>
            <dd className="text-fg-2">
              {SOURCE_LABELS[item.discoverySource ?? ""] ?? item.discoverySource ?? "—"}
              {item.discoveryQuery ? <span className="text-faint"> · {item.discoveryQuery}</span> : null}
            </dd>
            <dt className="text-muted">Relevance</dt>
            <dd className="flex flex-wrap items-center gap-1.5 text-fg-2">
              <RelevanceScore value={item.relevance} />
              <span className="text-faint">
                keywords {item.heuristicScore}
                {item.aiRelevance !== null ? ` · Grok ${item.aiRelevance}` : ""}
              </span>
            </dd>
            {item.triageReason && (
              <>
                <dt className="text-muted">Grok triage</dt>
                <dd className="text-[12px] italic text-muted">{item.triageReason}</dd>
              </>
            )}
            {item.contentType && (
              <>
                <dt className="text-muted">Type</dt>
                <dd>
                  <Badge>{CONTENT_TYPE_LABELS[item.contentType] ?? item.contentType}</Badge>
                </dd>
              </>
            )}
          </dl>
        </div>

        {/* ------------- breakdown ------------- */}
        <div className="min-w-0">
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "transcript",
                label: (
                  <>
                    Transcript <TranscriptStatusBadge status={item.transcriptStatus} compactMode />
                  </>
                ),
              },
              { value: "breakdown", label: <>Creative breakdown {item.analysis?.status === "completed" && <Badge tone="ai">AI</Badge>}</> },
              { value: "adapt", label: <>Adapt for my brand {item.adaptations.length > 0 && <Badge>{item.adaptations.length}</Badge>}</> },
              { value: "notes", label: <>Notes &amp; collections</> },
            ]}
            className="mb-6"
          />
          {tab === "transcript" && (
            <div>
              <p className="mb-4 text-[12px] text-muted">Original spoken words, verbatim from the speech-to-text model. No AI rewriting.</p>
              <TranscriptView postId={item.id} transcripts={item.transcripts} onUpdated={(t) => patch({ transcripts: t, transcriptStatus: t[0]?.status ?? null })} />
            </div>
          )}
          {tab === "breakdown" && <AnalysisPanel item={item} grokReady={grokReady} onUpdated={(a) => patch({ analysis: a, hasAnalysis: a?.status === "completed" })} />}
          {tab === "adapt" && (
            <AdaptPanel
              item={item}
              readiness={settings ? { promptConfigured: Boolean(settings.adaptation.prompt?.trim()), grokConfigured: settings.integrations.grok } : null}
              onChange={(adaptations) => patch({ adaptations })}
            />
          )}
          {tab === "notes" && <NotesPanel item={item} onChange={(savedInfo) => patch({ savedInfo, saved: Boolean(savedInfo) })} />}
        </div>
      </div>
    </div>
  );
}
