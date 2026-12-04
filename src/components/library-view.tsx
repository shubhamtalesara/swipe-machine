"use client";

import Link from "next/link";
import { Clapperboard, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { CONTENT_TYPE_LABELS, CONTENT_TYPES, type CreativeCardDTO } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { CreativeCard } from "./creative-card";
import { useMeta } from "./meta-context";
import { Button, Empty, Input, Select, Spinner } from "./ui";

const SORTS = [
  { value: "rank", label: "Top performing" },
  { value: "likes", label: "Most liked" },
  { value: "views", label: "Most viewed" },
  { value: "reposts", label: "Most reposted" },
  { value: "discovered", label: "Recently discovered" },
  { value: "published", label: "Recently published" },
  { value: "relevance", label: "Highest relevance" },
];
const LIKE_STEPS = [
  { value: "", label: "Any likes" },
  { value: "500", label: "500+ likes" },
  { value: "1000", label: "1K+ likes" },
  { value: "5000", label: "5K+ likes" },
  { value: "10000", label: "10K+ likes" },
  { value: "50000", label: "50K+ likes" },
];
const TRANSCRIPT = [
  { value: "", label: "Any transcript" },
  { value: "completed", label: "Transcribed" },
  { value: "pending", label: "Not yet transcribed" },
  { value: "failed", label: "Transcript failed" },
];

const PAGE = 48;
const FILTER_KEYS = ["q", "sort", "minLikes", "type", "creator", "from", "to", "transcript", "rel", "collection"] as const;

export interface LibraryViewProps {
  /** Filters that are locked for this view (e.g. creator page, swipe file). */
  fixed?: Record<string, string>;
  hideCreatorFilter?: boolean;
  emptyTitle?: string;
  emptyBody?: React.ReactNode;
}

export function LibraryView({ fixed = {}, hideCreatorFilter, emptyTitle, emptyBody }: LibraryViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { meta } = useMeta();
  const [items, setItems] = useState<CreativeCardDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(true);

  const get = useCallback((k: string) => params.get(k) ?? "", [params]);
  const relevantOnly = (fixed.rel ?? get("rel")) !== "all";
  const fixedKey = JSON.stringify(fixed);

  const query = useMemo(() => {
    const q = new URLSearchParams();
    for (const k of FILTER_KEYS) {
      const v = params.get(k);
      if (!v) continue;
      if (k === "rel") continue;
      if (k === "type") q.set("type", v);
      else if (k === "collection") q.set("collection", v);
      else q.set(k, v);
    }
    if (relevantOnly && meta) q.set("minRelevance", String(meta.defaults.minRelevance));
    for (const [k, v] of Object.entries(JSON.parse(fixedKey) as Record<string, string>)) if (k !== "rel") q.set(k, v);
    q.set("limit", String(PAGE));
    return q;
  }, [params, relevantOnly, meta, fixedKey]);

  const queryKey = query.toString();
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = loadedKey !== queryKey;

  const fetchPage = useCallback(
    (key: string) =>
      api<{ items: CreativeCardDTO[]; total: number }>(`/api/creatives?${key}`).then(
        (r) => {
          setItems(r.items);
          setTotal(r.total);
          setError(null);
          setLoadedKey(key);
        },
        (e) => {
          setError(e instanceof Error ? e.message : String(e));
          setLoadedKey(key);
        },
      ),
    [],
  );

  useEffect(() => {
    if (!meta) return; // wait for defaults (relevance threshold)
    void fetchPage(queryKey);
  }, [fetchPage, queryKey, meta]);

  useEffect(() => {
    const h = () => void fetchPage(queryKey);
    window.addEventListener("swipe:refresh", h);
    return () => window.removeEventListener("swipe:refresh", h);
  }, [fetchPage, queryKey]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const q = new URLSearchParams(query);
      q.set("offset", String(items.length));
      const r = await api<{ items: CreativeCardDTO[]; total: number }>(`/api/creatives?${q}`);
      setItems((prev) => [...prev, ...r.items.filter((i) => !prev.some((p) => p.id === i.id))]);
      setTotal(r.total);
    } finally {
      setLoadingMore(false);
    }
  };

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  const activeFilters = FILTER_KEYS.filter((k) => k !== "sort" && k !== "rel" && k !== "collection" && params.get(k));
  const clear = () => {
    const next = new URLSearchParams();
    if (params.get("sort")) next.set("sort", params.get("sort")!);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const creatorOptions = [{ value: "", label: "All creators" }, ...(meta?.creators ?? []).map((c) => ({ value: c.handle, label: `@${c.handle} (${c.n})` }))];

  return (
    <div>
      {/* filter bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5">
        <Select aria-label="Sort" value={get("sort") || "rank"} onChange={(v) => set("sort", v === "rank" ? "" : v)} options={SORTS} />
        {!fixed.rel && (
        <div className="flex rounded-md border border-line p-0.5">
          {[
            ["", "Relevant"],
            ["all", "All"],
          ].map(([v, l]) => (
            <button
              key={l}
              onClick={() => set("rel", v)}
              className={cn(
                "cursor-pointer rounded px-2.5 py-1 text-[12px] transition-colors",
                (get("rel") || "") === v ? "bg-surface-3 text-fg" : "text-muted hover:text-fg-2",
              )}
              title={v ? "Show every discovered video" : `Hide posts below ${meta?.defaults.minRelevance ?? "—"} relevance`}
            >
              {l}
            </button>
          ))}
        </div>
        )}
        <Button size="sm" variant="ghost" onClick={() => setShowFilters((s) => !s)} className={cn(showFilters && "text-fg")}>
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters{activeFilters.length ? ` · ${activeFilters.length}` : ""}
        </Button>
        {activeFilters.length > 0 && (
          <Button size="sm" variant="ghost" onClick={clear}>
            <X className="h-3.5 w-3.5" />
            Clear
          </Button>
        )}
        <div className="tabular ml-auto font-mono text-[11.5px] text-muted">
          {loading ? "…" : `${total.toLocaleString()} creative${total === 1 ? "" : "s"}`}
        </div>
      </div>
      {showFilters && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface/40 px-5 py-2.5">
          <Select aria-label="Minimum likes" value={get("minLikes")} onChange={(v) => set("minLikes", v)} options={LIKE_STEPS} />
          <Select
            aria-label="Content type"
            value={get("type")}
            onChange={(v) => set("type", v)}
            options={[{ value: "", label: "All types" }, ...CONTENT_TYPES.map((t) => ({ value: t, label: CONTENT_TYPE_LABELS[t] }))]}
          />
          {!hideCreatorFilter && <Select aria-label="Creator" value={get("creator")} onChange={(v) => set("creator", v)} options={creatorOptions} className="max-w-[220px]" />}
          <Select aria-label="Transcript" value={get("transcript")} onChange={(v) => set("transcript", v)} options={TRANSCRIPT} />
          <div className="flex items-center gap-1.5">
            <span className="label">Published</span>
            <Input type="date" aria-label="From date" value={get("from")} onChange={(e) => set("from", e.target.value)} className="h-8 w-[140px] text-[12px]" />
            <span className="text-faint">–</span>
            <Input type="date" aria-label="To date" value={get("to")} onChange={(e) => set("to", e.target.value)} className="h-8 w-[140px] text-[12px]" />
          </div>
          {get("q") && (
            <span className="flex items-center gap-1 rounded border border-line-strong px-2 py-1 text-[12px] text-fg-2">
              “{get("q")}”
              <button className="cursor-pointer text-muted hover:text-fg" onClick={() => set("q", "")} aria-label="Clear search">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>
      )}

      {/* grid */}
      <div className="p-5">
        {error ? (
          <Empty title="Couldn't load creatives">{error}</Empty>
        ) : loading && !items.length ? (
          <div className="flex justify-center py-24">
            <Spinner />
          </div>
        ) : !items.length ? (
          <Empty title={activeFilters.length || get("q") ? "No creatives match these filters" : (emptyTitle ?? "No creatives yet")} icon={<Clapperboard className="h-6 w-6" />}>
            {activeFilters.length || get("q") ? (
              relevantOnly ? 'Try clearing filters or switching to "All".' : "Try clearing filters."
            ) : (
              emptyBody ?? <NoDataHint />
            )}
          </Empty>
        ) : (
          <>
            <div className={cn("grid grid-cols-[repeat(auto-fill,minmax(214px,1fr))] gap-4", loading && "opacity-60")}>
              {items.map((item) => (
                <CreativeCard key={item.id} item={item} onChange={(n) => setItems((prev) => prev.map((p) => (p.id === n.id ? n : p)))} />
              ))}
            </div>
            {items.length < total && (
              <div className="mt-8 flex justify-center">
                <Button variant="outline" onClick={loadMore} loading={loadingMore}>
                  Load more ({total - items.length} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function NoDataHint() {
  const { meta } = useMeta();
  const i = meta?.integrations;
  if (!i) return null;
  const sources = [i.xApi && "X API search", i.grok && "Grok X search"].filter(Boolean);
  return (
    <>
      {sources.length ? (
        <>
          Discovery is connected via {sources.join(" + ")}. Click <span className="text-fg">Run discovery</span> to pull today&apos;s top video
          creatives, or <span className="text-fg">Add post</span> to save a specific one.
        </>
      ) : (
        <>
          No discovery source is connected yet. Add your xAI key in <Link href="/settings#keys" className="text-fg-2 underline decoration-faint underline-offset-2 hover:text-accent">Settings → API keys</Link>{i.xEmbedFallback ? ", or add individual posts by URL with Add post" : ""}.
        </>
      )}
    </>
  );
}
