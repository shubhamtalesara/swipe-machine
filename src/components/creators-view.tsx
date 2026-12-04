"use client";

import { Ban, Star, UserCheck, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import type { CreatorDTO } from "@/lib/db/types";
import { cn, compact, timeAgo } from "@/lib/utils";
import { useMeta } from "./meta-context";
import { Avatar, Badge, Button, Empty, Input, Select, Spinner, Tabs } from "./ui";

type View = "all" | "followed" | "suggested" | "excluded";

const SORTS = [
  { value: "relevance", label: "DR relevance" },
  { value: "avg_likes", label: "Avg. likes" },
  { value: "posts", label: "Creatives found" },
  { value: "followers", label: "Followers" },
  { value: "recent", label: "Recently active" },
];

export function CreatorsView() {
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState("relevance");
  const [q, setQ] = useState("");
  const { meta } = useMeta();
  const path = `/api/creators?view=${view}&sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const { data, loading, setData, reload } = useApi<{ creators: CreatorDTO[] }>(path);
  const [handle, setHandle] = useState("");
  const [adding, setAdding] = useState(false);
  const [addErr, setAddErr] = useState<string | null>(null);

  const update = async (c: CreatorDTO, flags: Partial<Pick<CreatorDTO, "isFollowed" | "isPrioritized" | "isExcluded">>) => {
    const next = await api<CreatorDTO>(`/api/creators/${c.id}`, { method: "PATCH", json: flags });
    setData((d) => (d ? { creators: d.creators.map((x) => (x.id === c.id ? next : x)) } : d));
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setAddErr(null);
    try {
      await api("/api/creators", { method: "POST", json: { handle } });
      setHandle("");
      setView("followed");
      await reload();
    } catch (err) {
      setAddErr(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="px-5 py-5">
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Creators</h1>
          <p className="mt-1 max-w-xl text-[12.5px] text-muted">
            Media buyers, creative strategists and DTC founders found through discovery. Followed and prioritized creators are pulled every run;
            accounts that relevant creators keep mentioning appear in Suggested.
          </p>
        </div>
        <form onSubmit={add} className="ml-auto flex items-start gap-2">
          <div>
            <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle or profile URL" className="w-[220px]" />
            {addErr && <p className="mt-1 text-[11.5px] text-bad">{addErr}</p>}
          </div>
          <Button type="submit" variant="outline" loading={adding} disabled={!handle.trim()}>
            <UserPlus className="h-3.5 w-3.5" />
            Add creator
          </Button>
        </form>
      </div>
      {meta && !meta.integrations.xApi && (
        <p className="mb-3 text-[12px] text-muted">
          Profile details (bio, followers) are filled in from the X API. Without <code className="font-mono">X_BEARER_TOKEN</code>, manually added creators are
          pulled through Grok X search and show handle-only until one of their posts is discovered.
        </p>
      )}

      <div className="mb-4 flex items-center gap-3">
        <Tabs<View>
          value={view}
          onChange={setView}
          tabs={[
            { value: "all", label: "All" },
            { value: "followed", label: "Following" },
            { value: "suggested", label: "Suggested" },
            { value: "excluded", label: "Excluded" },
          ]}
          className="flex-1"
        />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="h-8 w-[180px]" />
        <Select aria-label="Sort creators" value={sort} onChange={setSort} options={SORTS} />
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : !data?.creators.length ? (
        <Empty title={view === "suggested" ? "No suggestions yet" : "No creators here yet"} icon={<Users className="h-6 w-6" />}>
          {view === "suggested"
            ? "Suggestions appear when several relevant creators mention or quote the same account."
            : view === "all"
              ? "Creators are added automatically as discovery finds their posts."
              : null}
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-surface text-left">
                <th className="label px-3 py-2 font-normal">Creator</th>
                <th className="label px-3 py-2 text-right font-normal">Followers</th>
                <th className="label px-3 py-2 text-right font-normal">Creatives</th>
                <th className="label px-3 py-2 text-right font-normal">Avg likes</th>
                <th className="label px-3 py-2 text-right font-normal">Eng. rate</th>
                <th className="label px-3 py-2 text-right font-normal">Relevance</th>
                <th className="label px-3 py-2 font-normal">Last found</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="tabular">
              {data.creators.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0 hover:bg-surface/60">
                  <td className="px-3 py-2.5">
                    <Link href={`/creators/${c.handle}`} className="flex items-center gap-2.5">
                      <Avatar src={c.profileImageUrl} alt={c.handle} size={30} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-fg">{c.name ?? c.handle}</span>
                          {c.isPrioritized && <Star className="h-3 w-3 fill-accent text-accent" />}
                          {c.source === "manual" && <Badge>manual</Badge>}
                          {c.source === "network" && <Badge tone="ai">{c.networkMentions} mentions</Badge>}
                        </div>
                        <div className="max-w-[360px] truncate text-[11.5px] text-muted">
                          @{c.handle}
                          {c.bio ? ` · ${c.bio}` : ""}
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-fg-2">{compact(c.followers)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-fg-2">{c.postCount}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-fg-2">{compact(c.avgLikes === null ? null : Math.round(c.avgLikes))}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-fg-2">{c.avgEngagementRate === null ? "—" : `${(c.avgEngagementRate * 100).toFixed(1)}%`}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-fg-2">{c.relevance || "—"}</td>
                  <td className="px-3 py-2.5 text-muted">{timeAgo(c.lastDiscoveredAt)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1">
                      <IconToggle on={c.isFollowed} label={c.isFollowed ? "Unfollow" : "Follow (pull every run)"} onClick={() => update(c, { isFollowed: !c.isFollowed, isExcluded: false })}>
                        <UserCheck className="h-3.5 w-3.5" />
                      </IconToggle>
                      <IconToggle on={c.isPrioritized} label={c.isPrioritized ? "Remove priority" : "Prioritize in discovery"} onClick={() => update(c, { isPrioritized: !c.isPrioritized, isExcluded: false })}>
                        <Star className="h-3.5 w-3.5" />
                      </IconToggle>
                      <IconToggle on={c.isExcluded} danger label={c.isExcluded ? "Include again" : "Exclude (irrelevant)"} onClick={() => update(c, { isExcluded: !c.isExcluded, ...(c.isExcluded ? {} : { isFollowed: false, isPrioritized: false }) })}>
                        <Ban className="h-3.5 w-3.5" />
                      </IconToggle>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function IconToggle({ on, label, onClick, children, danger }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={on}
      className={cn(
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors",
        on ? (danger ? "border-bad/40 bg-bad/10 text-bad" : "border-accent/40 bg-accent/10 text-accent") : "border-line text-muted hover:border-line-strong hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
