"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import type { CollectionDTO, CreativeDetailDTO, SavedInfoDTO } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { Button, Input, Spinner, Textarea } from "./ui";

/** Swipe-file controls: save, notes, tags, collections. */
export function NotesPanel({ item, onChange }: { item: CreativeDetailDTO; onChange: (saved: SavedInfoDTO | null) => void }) {
  const { data } = useApi<{ collections: CollectionDTO[]; tags: { tag: string; n: number }[] }>("/api/collections");
  const info = item.savedInfo;
  const [notes, setNotes] = useState(info?.notes ?? "");
  const [tags, setTags] = useState<string[]>(info?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [cols, setCols] = useState<string[]>(info?.collectionIds ?? []);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/saved/${item.id}`, { method: "PUT", json: { notes: notes || null, tags } });
      await api(`/api/saved/${item.id}/collections`, { method: "PUT", json: { collectionIds: cols } });
      onChange({ notes: notes || null, tags, collectionIds: cols, savedAt: info?.savedAt ?? new Date().toISOString() });
      setSavedAt(Date.now());
    } finally {
      setSaving(false);
    }
  };

  const addTag = (t: string) => {
    const v = t.trim().toLowerCase();
    if (v && !tags.includes(v)) setTags([...tags, v]);
    setTagInput("");
  };

  return (
    <div className="max-w-2xl space-y-6">
      <section>
        <h3 className="label mb-2.5">Collections</h3>
        {!data ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {data.collections.map((c) => {
              const on = cols.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => setCols(on ? cols.filter((x) => x !== c.id) : [...cols, c.id])}
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12.5px] transition-colors",
                    on ? "border-accent/50 bg-accent/10 text-fg" : "border-line text-fg-2 hover:border-line-strong",
                  )}
                >
                  {on && <Check className="h-3 w-3 text-accent" />}
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h3 className="label mb-2.5">Tags</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded border border-line-strong px-2 py-0.5 text-[12px] text-fg-2">
              #{t}
              <button className="cursor-pointer text-faint hover:text-fg" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Remove ${t}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <Input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag(tagInput);
              }
            }}
            onBlur={() => tagInput && addTag(tagInput)}
            placeholder="Add tag + Enter"
            className="h-7 w-40 text-[12px]"
            list="tag-suggestions"
          />
          <datalist id="tag-suggestions">
            {data?.tags.map((t) => (
              <option key={t.tag} value={t.tag} />
            ))}
          </datalist>
        </div>
      </section>

      <section>
        <h3 className="label mb-2.5">Notes</h3>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={7} placeholder="What makes this work? Angles to test, shot ideas, offer notes…" />
      </section>

      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={save} loading={saving}>
          {info ? "Save changes" : "Save to swipe file"}
        </Button>
        {info && (
          <Button
            variant="ghost"
            onClick={async () => {
              await api(`/api/saved/${item.id}`, { method: "DELETE" });
              setCols([]);
              onChange(null);
            }}
          >
            Remove from swipe file
          </Button>
        )}
        {savedAt && <span className="text-[12px] text-ok">Saved</span>}
      </div>
    </div>
  );
}
