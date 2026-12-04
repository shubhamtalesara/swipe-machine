"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { formatTimestamp } from "@/lib/analysis/prompts";
import { api } from "@/lib/client/api";
import { CONTENT_TYPE_LABELS, type AnalysisDTO, type CreativeDetailDTO } from "@/lib/db/types";
import { timeAgo } from "@/lib/utils";
import { Badge, Button, CopyButton } from "./ui";

/** AI breakdown — visually distinct (blue "AI" accent) from the verbatim transcript. */
export function AnalysisPanel({ item, onUpdated, grokReady }: { item: CreativeDetailDTO; onUpdated: (a: AnalysisDTO | null) => void; grokReady: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hasTranscript = item.transcripts.some((t) => t.status === "completed");
  const a = item.analysis;

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ status: string; error?: string; analysis: AnalysisDTO | null }>(`/api/creatives/${item.id}/analyze`, { method: "POST" });
      if (r.status === "failed") setErr(r.error ?? "Analysis failed");
      onUpdated(r.analysis);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-md border border-ai/25 bg-ai/5 px-3 py-2">
      <Sparkles className="h-3.5 w-3.5 text-ai" />
      <span className="text-[12px] text-ai">AI-generated analysis</span>
      <span className="text-[12px] text-muted">— interpretation by Grok, not the creator&apos;s words. Quotes are taken from the transcript.</span>
      {a?.status === "completed" && <span className="ml-auto font-mono text-[11px] text-muted">{a.model} · {timeAgo(a.createdAt)}</span>}
    </div>
  );

  const hasResult = a?.status === "completed" && a.result;
  if (!grokReady && !hasResult) {
    return (
      <>
        {header}
        <p className="text-[13px] text-muted">
          Pending integration — add your xAI key in <Link href="/settings#keys" className="text-fg-2 underline decoration-faint underline-offset-2 hover:text-accent">Settings → API keys</Link> to enable Grok creative breakdowns.
        </p>
      </>
    );
  }
  if (!hasTranscript && !hasResult) {
    return (
      <>
        {header}
        <p className="text-[13px] text-muted">The breakdown is generated from the transcript. It will run automatically once this video is transcribed.</p>
      </>
    );
  }
  if (!a || a.status !== "completed" || !a.result) {
    return (
      <>
        {header}
        {a?.status === "failed" && <p className="mb-3 text-[12.5px] text-bad">Last attempt failed: {a.error}</p>}
        <Button variant="primary" onClick={run} loading={busy}>
          <Sparkles className="h-3.5 w-3.5" />
          Analyze with Grok
        </Button>
        {err && <p className="mt-3 text-[12.5px] text-bad">{err}</p>}
      </>
    );
  }

  const r = a.result;
  return (
    <div>
      {header}
      <div className="space-y-7">
        <Section title="Summary">
          <p className="text-[14px] leading-relaxed text-fg">{r.summary}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone="ai">{CONTENT_TYPE_LABELS[r.content_type] ?? r.content_type}</Badge>
            {r.storytelling_structure.framework && <Badge>{r.storytelling_structure.framework}</Badge>}
          </div>
        </Section>

        <div className="grid gap-3 md:grid-cols-3">
          <Beat label="Hook" kind={r.hook.type} text={r.hook.text} note={r.hook.why_it_works} />
          <Beat label="Body" text={r.body.text} note={r.body.summary} clamp />
          <Beat label="CTA" kind={r.cta?.type} text={r.cta?.text ?? ""} note={r.cta ? undefined : "No explicit call to action."} />
        </div>

        {r.scenes.length > 0 && (
          <Section title="Script by scene">
            <ol className="divide-y divide-line rounded-md border border-line">
              {r.scenes.map((s, i) => (
                <li key={i} className="grid grid-cols-[88px_1fr] gap-3 px-3 py-2.5">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wide text-ai">{s.label}</div>
                    {s.start !== null && (
                      <div className="tabular font-mono text-[11px] text-faint">
                        {formatTimestamp(s.start)}
                        {s.end !== null ? `–${formatTimestamp(s.end)}` : ""}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-[13.5px] leading-relaxed text-fg">“{s.text}”</p>
                    {s.purpose && <p className="mt-1 text-[12px] text-muted">{s.purpose}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Section title="Persuasion angles">
            <List items={r.persuasion_angles.map((p) => [p.angle, p.evidence])} />
          </Section>
          <Section title="Emotional triggers">
            <List items={r.emotional_triggers.map((p) => [p.trigger, p.evidence])} />
          </Section>
        </div>

        {r.storytelling_structure.beats.length > 0 && (
          <Section title={`Story structure · ${r.storytelling_structure.framework}`}>
            <ol className="flex flex-wrap items-center gap-1.5">
              {r.storytelling_structure.beats.map((b, i) => (
                <li key={i} className="flex items-center gap-1.5 text-[12.5px] text-fg-2">
                  <span className="rounded border border-line-strong px-2 py-1">{b}</span>
                  {i < r.storytelling_structure.beats.length - 1 && <span className="text-faint">→</span>}
                </li>
              ))}
            </ol>
          </Section>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Section title="Target audience">
            <p className="text-[13px] leading-relaxed text-fg-2">{r.target_audience || "—"}</p>
          </Section>
          <Section title="Offer">
            <p className="text-[13px] leading-relaxed text-fg-2">{r.offer || "No explicit offer."}</p>
          </Section>
        </div>

        {r.notable_techniques.length > 0 && (
          <Section title="Techniques worth stealing">
            <ul className="list-disc space-y-1 pl-4 text-[13px] text-fg-2 marker:text-faint">
              {r.notable_techniques.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </Section>
        )}

        <div className="flex gap-2 border-t border-line pt-4">
          <CopyButton text={JSON.stringify(r, null, 2)} label="Copy as JSON" />
          <Button size="sm" variant="ghost" onClick={run} loading={busy} disabled={!grokReady || !hasTranscript}>
            Re-run analysis
          </Button>
          {err && <span className="text-[12px] text-bad">{err}</span>}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="label mb-2.5">{title}</h3>
      {children}
    </section>
  );
}

function Beat({ label, kind, text, note, clamp }: { label: string; kind?: string; text: string; note?: string; clamp?: boolean }) {
  return (
    <div className="flex flex-col rounded-md border border-line bg-surface-2 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-mono text-[11px] uppercase tracking-wide text-ai">{label}</span>
        {kind && <span className="truncate text-[11px] text-muted">{kind}</span>}
        {text && <CopyButton text={text} size="icon" className="ml-auto h-6 w-6 border-0" />}
      </div>
      {text ? <p className={`text-[13px] leading-relaxed text-fg ${clamp ? "line-clamp-6" : ""}`}>“{text}”</p> : null}
      {note && <p className="mt-2 text-[12px] leading-snug text-muted">{note}</p>}
    </div>
  );
}

function List({ items }: { items: [string, string][] }) {
  if (!items.length) return <p className="text-[13px] text-muted">None identified.</p>;
  return (
    <ul className="space-y-2">
      {items.map(([k, v], i) => (
        <li key={i}>
          <div className="text-[13px] text-fg">{k}</div>
          {v && <div className="text-[12px] italic text-muted">“{v}”</div>}
        </li>
      ))}
    </ul>
  );
}
