"use client";

import { Download, Lock, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client/api";
import type { AdaptationDTO, CreativeDetailDTO } from "@/lib/db/types";
import { timeAgo } from "@/lib/utils";
import { Badge, Button, CopyButton, Input, Textarea } from "./ui";

export interface AdaptReadiness {
  promptConfigured: boolean;
  grokConfigured: boolean;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Phase 4 — original vs. adapted script, side by side. */
export function AdaptPanel({
  item,
  readiness,
  onChange,
}: {
  item: CreativeDetailDTO;
  readiness: AdaptReadiness | null;
  onChange: (list: AdaptationDTO[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const transcript = item.transcripts.find((t) => t.status === "completed");
  const [selectedId, setSelectedId] = useState<string | null>(item.adaptations[0]?.id ?? null);
  const selected = item.adaptations.find((a) => a.id === selectedId) ?? item.adaptations[0] ?? null;

  const ready = readiness?.promptConfigured && readiness.grokConfigured && transcript;

  const adapt = async () => {
    setBusy(true);
    setErr(null);
    try {
      const a = await api<AdaptationDTO>(`/api/creatives/${item.id}/adapt`, { method: "POST", json: { transcriptId: transcript?.id } });
      onChange([a, ...item.adaptations]);
      setSelectedId(a.id);
      if (a.status === "failed") setErr(a.error);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {!readiness?.promptConfigured && (
        <div className="flex items-start gap-3 rounded-md border border-warn/30 bg-warn/5 p-3.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
          <div className="text-[13px] leading-relaxed">
            <p className="text-fg">Pending integration — your brand adaptation prompt hasn&apos;t been added yet.</p>
            <p className="mt-1 text-muted">
              The workflow is wired end to end (transcript → your prompt → Grok → side-by-side editor). Paste your prompt in{" "}
              <Link href="/settings#adaptation" className="text-fg-2 underline decoration-faint underline-offset-2 hover:text-accent">
                Settings → Brand adaptation
              </Link>{" "}
              to enable it.
            </p>
          </div>
        </div>
      )}
      {readiness && !readiness.grokConfigured && (
        <p className="text-[12.5px] text-muted">
          Pending integration — add your xAI key in <Link href="/settings#keys" className="text-fg-2 underline decoration-faint underline-offset-2 hover:text-accent">Settings → API keys</Link>.
        </p>
      )}
      {!transcript && <p className="text-[12.5px] text-muted">Adaptation needs a completed transcript of this video.</p>}

      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={adapt} loading={busy} disabled={!ready}>
          <Wand2 className="h-3.5 w-3.5" />
          Adapt for my brand
        </Button>
        {item.adaptations.length > 1 && (
          <select
            aria-label="Version"
            value={selected?.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-8 rounded-md border border-line bg-surface px-2 text-[12px] text-fg-2"
          >
            {item.adaptations.map((a, i) => (
              <option key={a.id} value={a.id}>
                {a.title || `Version ${item.adaptations.length - i}`} · {timeAgo(a.createdAt)}
              </option>
            ))}
          </select>
        )}
        {err && <span className="text-[12px] text-bad">{err}</span>}
      </div>

      {transcript && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col">
            <div className="mb-2 flex items-center gap-2">
              <span className="label">Original script</span>
              <Badge>verbatim</Badge>
              <CopyButton text={transcript.text ?? ""} className="ml-auto" />
            </div>
            <div className="h-[460px] overflow-y-auto whitespace-pre-wrap rounded-md border border-line bg-surface-2 p-3.5 text-[13.5px] leading-relaxed text-fg-2">
              {transcript.text}
            </div>
          </div>
          {selected ? (
            <AdaptationEditor
              key={selected.id}
              a={selected}
              handle={item.creator?.handle ?? "creator"}
              onSaved={(next) => onChange(item.adaptations.map((x) => (x.id === next.id ? next : x)))}
              onDeleted={() => {
                const rest = item.adaptations.filter((x) => x.id !== selected.id);
                onChange(rest);
                setSelectedId(rest[0]?.id ?? null);
              }}
            />
          ) : (
            <div className="flex flex-col">
              <div className="mb-2">
                <span className="label">Adapted script</span>
              </div>
              <div className="flex h-[460px] items-center justify-center rounded-md border border-dashed border-line p-6 text-center text-[12.5px] text-faint">
                {ready ? "Click “Adapt for my brand” to generate your version." : "Adapted scripts will appear here."}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AdaptationEditor({
  a,
  handle,
  onSaved,
  onDeleted,
}: {
  a: AdaptationDTO;
  handle: string;
  onSaved: (a: AdaptationDTO) => void;
  onDeleted: () => void;
}) {
  const [text, setText] = useState(a.editedText ?? a.adaptedText ?? "");
  const [title, setTitle] = useState(a.title ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = text !== (a.editedText ?? a.adaptedText ?? "") || title !== (a.title ?? "");

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await api<AdaptationDTO>(`/api/adaptations/${a.id}`, { method: "PATCH", json: { editedText: text, title: title || null } }));
    } finally {
      setSaving(false);
    }
  };

  if (a.status === "failed") {
    return (
      <div className="flex flex-col">
        <span className="label mb-2">Adapted script</span>
        <div className="rounded-md border border-bad/30 bg-bad/5 p-3 text-[12.5px] text-bad">Generation failed: {a.error}</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="mb-2 flex items-center gap-2">
        <span className="label">Adapted script</span>
        <Badge tone="ai">{a.model}</Badge>
        {a.editedText && <Badge>edited</Badge>}
        <div className="ml-auto flex gap-1.5">
          <CopyButton text={text} />
          <Button
            size="sm"
            variant="outline"
            onClick={() => download(`${(title || `adapted-${handle}`).replace(/[^\w-]+/g, "-")}.md`, `# ${title || "Adapted script"}\n\n${text}\n`)}
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Delete version"
            onClick={async () => {
              if (!confirm("Delete this adapted version?")) return;
              await api(`/api/adaptations/${a.id}`, { method: "DELETE" });
              onDeleted();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className="mb-2" />
      <Textarea value={text} onChange={(e) => setText(e.target.value)} className="h-[418px] resize-none text-[13.5px]" />
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="primary" disabled={!dirty} loading={saving} onClick={save}>
          Save edits
        </Button>
      </div>
    </div>
  );
}
