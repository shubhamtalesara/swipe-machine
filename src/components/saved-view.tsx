"use client";

import { FolderPlus, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import type { CollectionDTO } from "@/lib/db/types";
import { cn, timeAgo } from "@/lib/utils";
import { LibraryView } from "./library-view";
import { useMeta } from "./meta-context";
import { Avatar, Button, CopyButton, Empty, Input, Spinner } from "./ui";

interface AdaptationRow {
  id: string;
  postId: string;
  title: string | null;
  text: string;
  edited: boolean;
  handle: string | null;
  thumbnailUrl: string | null;
  updatedAt: string;
}

export function SavedView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { meta } = useMeta();
  const view = params.get("view") === "adapted" ? "adapted" : "saved";
  const collection = params.get("collection") ?? "";
  const { data, reload } = useApi<{ collections: CollectionDTO[]; tags: { tag: string; n: number }[] }>("/api/collections");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const go = (p: Record<string, string>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(p)) if (v) next.set(k, v);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api("/api/collections", { method: "POST", json: { name: newName.trim() } });
      setNewName("");
      await reload();
    } finally {
      setCreating(false);
    }
  };

  const current = data?.collections.find((c) => c.id === collection);

  return (
    <div className="flex min-h-[calc(100vh-56px)]">
      <aside className="w-[232px] shrink-0 border-r border-line px-3 py-4">
        <div className="label mb-2 px-2">Swipe file</div>
        <NavItem active={view === "saved" && !collection} onClick={() => go({})} label="All saved" count={meta?.stats.saved} />
        <NavItem active={view === "adapted"} onClick={() => go({ view: "adapted" })} label="Adapted scripts" icon={<Wand2 className="h-3.5 w-3.5" />} />
        <div className="label mb-2 mt-6 px-2">Collections</div>
        {!data ? (
          <Spinner className="mx-2" />
        ) : (
          data.collections.map((c) => (
            <NavItem key={c.id} active={collection === c.id} onClick={() => go({ collection: c.id })} label={c.name} count={c.itemCount} />
          ))
        )}
        <form onSubmit={create} className="mt-3 flex gap-1.5 px-1">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection" className="h-7 text-[12px]" />
          <Button size="icon" variant="outline" className="h-7 w-7" loading={creating} aria-label="Create collection">
            {!creating && <FolderPlus className="h-3.5 w-3.5" />}
          </Button>
        </form>
        {data && data.tags.length > 0 && (
          <>
            <div className="label mb-2 mt-6 px-2">Tags</div>
            <div className="flex flex-wrap gap-1 px-2">
              {data.tags.map((t) => (
                <button
                  key={t.tag}
                  onClick={() => go({ ...(collection ? { collection } : {}), q: t.tag })}
                  className="cursor-pointer rounded border border-line px-1.5 py-0.5 text-[11.5px] text-muted hover:border-line-strong hover:text-fg-2"
                >
                  #{t.tag} <span className="text-faint">{t.n}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </aside>
      <div className="min-w-0 flex-1">
        {view === "adapted" ? (
          <AdaptedList />
        ) : (
          <>
            {current && (
              <div className="flex items-center gap-3 border-b border-line px-5 py-3">
                <h1 className="text-[15px] font-medium">{current.name}</h1>
                {current.description && <span className="text-[12.5px] text-muted">{current.description}</span>}
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={async () => {
                    if (!confirm(`Delete collection "${current.name}"? Saved creatives stay in your swipe file.`)) return;
                    await api(`/api/collections/${current.id}`, { method: "DELETE" });
                    await reload();
                    go({});
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete collection
                </Button>
              </div>
            )}
            <LibraryView
              key={collection}
              fixed={{ saved: "1", rel: "all", ...(collection ? { collection } : {}) }}
              emptyTitle={current ? "This collection is empty" : "Your swipe file is empty"}
              emptyBody="Save creatives from the library with the bookmark button, then organise them into collections from the creative's Notes tab."
            />
          </>
        )}
      </div>
    </div>
  );
}

function NavItem({ active, onClick, label, count, icon }: { active: boolean; onClick: () => void; label: string; count?: number; icon?: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors",
        active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface hover:text-fg-2",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="tabular ml-auto font-mono text-[11px] text-faint">{count}</span>}
    </button>
  );
}

function AdaptedList() {
  const { data, loading } = useApi<{ adaptations: AdaptationRow[] }>("/api/adaptations");
  if (loading && !data)
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  if (!data?.adaptations.length)
    return (
      <div className="p-5">
        <Empty title="No adapted scripts yet">Open a transcribed creative and use “Adapt for my brand” once your brand prompt is configured in Settings.</Empty>
      </div>
    );
  return (
    <div className="divide-y divide-line">
      {data.adaptations.map((a) => (
        <div key={a.id} className="flex gap-4 px-5 py-4">
          <Link href={`/creative/${a.postId}`} className="shrink-0">
            {a.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.thumbnailUrl} alt="" className="h-24 w-[72px] rounded object-cover" referrerPolicy="no-referrer" />
            ) : (
              <Avatar src={null} alt={a.handle ?? "?"} size={48} />
            )}
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Link href={`/creative/${a.postId}`} className="truncate text-[13.5px] font-medium hover:text-accent">
                {a.title ?? `Adapted from @${a.handle}`}
              </Link>
              <span className="text-[11.5px] text-muted">
                {a.edited ? "edited · " : ""}
                {timeAgo(a.updatedAt)}
              </span>
              <CopyButton text={a.text} className="ml-auto" />
            </div>
            <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-2">{a.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
