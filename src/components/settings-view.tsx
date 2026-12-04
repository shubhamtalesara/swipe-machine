"use client";

import { ChevronRight, Play, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import type { DiscoveryQueryDTO, JobRunDTO } from "@/lib/db/types";
import type { AdaptationSettings, DiscoverySettings, ProcessingSettings } from "@/lib/db/settings";
import type { IntegrationStatus, StorableKey } from "@/lib/env";
import { cn, dateTime, timeAgo } from "@/lib/utils";
import { useMeta } from "./meta-context";
import { Badge, Button, Field, Input, Spinner, Switch, Textarea } from "./ui";

interface SettingsResponse {
  discovery: DiscoverySettings;
  processing: ProcessingSettings;
  adaptation: AdaptationSettings;
  integrations: IntegrationStatus;
}

export function SettingsView() {
  const { data, reload } = useApi<SettingsResponse>("/api/settings");
  if (!data)
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  return (
    <div className="mx-auto max-w-[920px] space-y-12 px-6 py-8">
      <h1 className="text-[20px] font-semibold tracking-tight">Settings</h1>
      <ApiKeysSection i={data.integrations} onSaved={reload} />
      <Integrations i={data.integrations} />
      <DiscoverySection initial={data.discovery} onSaved={reload} />
      <QueriesSection />
      <ProcessingSection initial={data.processing} onSaved={reload} />
      <AdaptationSection initial={data.adaptation} grok={data.integrations.grok} model={data.integrations.grokModels.adaptation} onSaved={reload} />
      <JobsSection />
    </div>
  );
}

function Section({ id, title, description, children }: { id?: string; title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-[15px] font-medium">{title}</h2>
      {description && <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function useSaver<T extends object>(section: string, initial: T, onSaved: () => void) {
  const [value, setValue] = useState<T>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await api("/api/settings", { method: "PUT", json: { [section]: value } });
      setMsg("Saved");
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const set = <K extends keyof T>(k: K, v: T[K]) => setValue((p) => ({ ...p, [k]: v }));
  return { value, set, save, saving, msg, dirty };
}

function SaveRow({ save, saving, msg, dirty }: { save: () => void; saving: boolean; msg: string | null; dirty: boolean }) {
  return (
    <div className="mt-5 flex items-center gap-3">
      <Button variant="primary" onClick={save} loading={saving} disabled={!dirty}>
        Save
      </Button>
      {msg && <span className={cn("text-[12px]", msg === "Saved" ? "text-ok" : "text-bad")}>{msg}</span>}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-6 py-2.5">
      <div>
        <div className="text-[13px] text-fg">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-muted">{hint}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function NumberInput({ value, onChange, min = 0, max }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return <Input type="number" value={value} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} className="tabular w-full font-mono" />;
}

// ---------------------------------------------------------------------------
const KEY_FIELDS: { key: StorableKey; label: string; hint: string; where: string }[] = [
  { key: "XAI_API_KEY", label: "xAI (Grok)", hint: "Finds posts on X, scores them, writes breakdowns and adaptations.", where: "console.x.ai → API Keys" },
  { key: "DEEPGRAM_API_KEY", label: "Deepgram", hint: "Turns video audio into transcripts, with speakers.", where: "console.deepgram.com → API Keys" },
  { key: "X_BEARER_TOKEN", label: "X API (optional)", hint: "Paid X developer access: extra search + view counts.", where: "developer.x.com → your app → Bearer Token" },
  { key: "OPENAI_API_KEY", label: "OpenAI (optional)", hint: "Transcription alternative to Deepgram.", where: "platform.openai.com → API keys" },
  { key: "GROQ_API_KEY", label: "Groq (optional)", hint: "Transcription alternative to Deepgram.", where: "console.groq.com → API Keys" },
];

function ApiKeysSection({ i, onSaved }: { i: IntegrationStatus; onSaved: () => void }) {
  const [values, setValues] = useState<Partial<Record<StorableKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = Object.values(values).some((v) => v && v.trim());

  const send = async (patch: Partial<Record<StorableKey, string>>) => {
    setSaving(true);
    setMsg(null);
    try {
      await api("/api/settings/keys", { method: "PUT", json: patch });
      setValues({});
      setMsg("Saved");
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section
      id="keys"
      title="API keys"
      description="Paste your keys here. They’re stored in your database and only used on the server — they’re never shown again or sent to the browser."
    >
      <div className="divide-y divide-line rounded-lg border border-line">
        {KEY_FIELDS.map((f) => {
          const source = i.keys[f.key];
          return (
            <div key={f.key} className="grid gap-2 px-4 py-3 md:grid-cols-[200px_1fr] md:items-center md:gap-4">
              <div>
                <div className="flex items-center gap-2 text-[13px] text-fg">
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", source ? "bg-ok" : "bg-faint")} />
                  {f.label}
                </div>
                <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{f.hint}</div>
                <div className="mt-0.5 text-[11px] text-faint">{f.where}</div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((p) => ({ ...p, [f.key]: e.target.value }))}
                  placeholder={source === "env" ? "Set in hosting environment variables" : source ? "Saved ••••••••  (paste to replace)" : "Paste key"}
                  disabled={source === "env"}
                  className="min-w-0 flex-1 font-mono"
                />
                {source === "settings" && (
                  <Button size="icon" variant="ghost" onClick={() => send({ [f.key]: "" })} disabled={saving} aria-label={`Remove ${f.label} key`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex items-center gap-3">
        <Button variant="primary" onClick={() => send(values)} loading={saving} disabled={!dirty}>
          Save keys
        </Button>
        {msg && <span className={cn("text-[12px]", msg === "Saved" ? "text-ok" : "text-bad")}>{msg}</span>}
      </div>
    </Section>
  );
}

function Integrations({ i }: { i: IntegrationStatus }) {
  const rows: [string, boolean, string, string][] = [
    ["Database", i.database, "Postgres (e.g. Supabase)", "DATABASE_URL"],
    ["X API v2", i.xApi, "Keyword + creator discovery, full metrics (likes, reposts, views)", "X_BEARER_TOKEN"],
    [
      "X embed fallback",
      i.xEmbedFallback,
      "Fetch single posts by URL without an API token (likes + replies only)",
      "X_EMBED_FALLBACK",
    ],
    ["Grok (xAI)", i.grok, `X search discovery, triage, breakdowns, adaptation · ${i.grokModels.default}`, "XAI_API_KEY"],
    ["Transcription", Boolean(i.transcription), i.transcription ? `Provider: ${i.transcription}` : "Speech-to-text for video scripts", "DEEPGRAM_API_KEY | OPENAI_API_KEY | GROQ_API_KEY"],
    ["Password", i.auth, "Sign-in password for this dashboard", "APP_PASSWORD"],
    ["Daily cron", i.cronSecret, "Vercel Cron → /api/cron/daily and /api/cron/process", "CRON_SECRET"],
  ];
  return (
    <Section title="Integrations" description="What’s connected right now. Anything not connected is labelled “Pending integration” across the app.">
      <div className="divide-y divide-line rounded-lg border border-line">
        {rows.map(([name, ok, desc, envName]) => (
          <div key={name} className="flex items-center gap-4 px-4 py-2.5">
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", ok ? "bg-ok" : "bg-faint")} />
            <div className="w-[130px] shrink-0 text-[13px] text-fg">{name}</div>
            <div className="min-w-0 flex-1 text-[12px] text-muted">{desc}</div>
            <code className="hidden shrink-0 font-mono text-[11px] text-faint md:block">{envName}</code>
            <Badge tone={ok ? "ok" : "default"}>{ok ? "Connected" : "Pending"}</Badge>
          </div>
        ))}
      </div>
    </Section>
  );
}

function DiscoverySection({ initial, onSaved }: { initial: DiscoverySettings; onSaved: () => void }) {
  const s = useSaver("discovery", initial, onSaved);
  const v = s.value;
  const { reload } = useMeta();
  return (
    <Section title="Discovery" description="Runs daily via cron and on demand from “Run discovery”. Likes are the primary threshold; posts below it are never stored.">
      <div className="grid gap-5 md:grid-cols-3">
        <Field label="Minimum likes to ingest" hint="Applies to keyword search. Followed/prioritized creators use ¼ of this.">
          <NumberInput value={v.minLikes} onChange={(n) => s.set("minLikes", n)} />
          <div className="mt-1.5 flex gap-1">
            {[500, 1000, 5000].map((n) => (
              <button key={n} onClick={() => s.set("minLikes", n)} className={cn("cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[11px]", v.minLikes === n ? "border-accent/50 text-accent" : "border-line text-muted hover:text-fg-2")}>
                {n >= 1000 ? `${n / 1000}K` : n}+
              </button>
            ))}
          </div>
        </Field>
        <Field label="Library relevance threshold" hint='Posts below this are hidden in the default “Relevant” view (0–100).'>
          <NumberInput value={v.minRelevance} max={100} onChange={(n) => s.set("minRelevance", n)} />
        </Field>
        <Field label="Max creators pulled per run">
          <NumberInput value={v.maxCreatorsPerRun} onChange={(n) => s.set("maxCreatorsPerRun", n)} />
        </Field>
        <Field label="Refresh metrics for posts newer than (days)">
          <NumberInput value={v.refreshWindowDays} onChange={(n) => s.set("refreshWindowDays", n)} />
        </Field>
        <Field label="Suggest a creator after N mentions" hint="Distinct relevant creators that mention/quote the account.">
          <NumberInput value={v.networkMentionThreshold} min={1} onChange={(n) => s.set("networkMentionThreshold", n)} />
        </Field>
      </div>
      <div className="mt-4 divide-y divide-line border-y border-line">
        <Toggle label="X API keyword search" hint="Official recent-search endpoint (last 7 days, video posts only)." checked={v.useXApiSearch} onChange={(b) => s.set("useXApiSearch", b)} />
        <Toggle label="Grok X search" hint="Grok searches X for matching posts; every result is re-fetched from X before storing." checked={v.useGrokSearch} onChange={(b) => s.set("useGrokSearch", b)} />
        <Toggle label="Pull creator timelines" hint="Recent videos from followed, prioritized and top-relevance creators plus suggested accounts." checked={v.pullCreatorTimelines} onChange={(b) => s.set("pullCreatorTimelines", b)} />
      </div>
      <SaveRow
        {...s}
        save={async () => {
          await s.save();
          await reload();
        }}
      />
    </Section>
  );
}

function QueriesSection() {
  const { data, reload } = useApi<{ queries: DiscoveryQueryDTO[] }>("/api/discovery-queries");
  const [label, setLabel] = useState("");
  const [query, setQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await api("/api/discovery-queries", { method: "POST", json: { label, query } });
      setLabel("");
      setQuery("");
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Section
      title="Search topics"
      description={
        <>
          Each topic runs as an X search (with <code className="font-mono">has:videos -is:retweet -is:reply</code> appended) and as a Grok X search prompt. Uses X
          search syntax: quotes, OR, parentheses.
        </>
      }
    >
      {!data ? (
        <Spinner />
      ) : (
        <div className="divide-y divide-line rounded-lg border border-line">
          {data.queries.map((q) => (
            <QueryRow key={q.id} q={q} onChange={reload} />
          ))}
        </div>
      )}
      <form onSubmit={add} className="mt-3 flex gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. Supplement ads)" className="w-[200px]" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder='Query, e.g. (supplement OR gummies) ("ugc ad" OR hook)' className="flex-1 font-mono text-[12px]" />
        <Button type="submit" variant="outline" disabled={!label.trim() || query.trim().length < 2}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </form>
      {err && <p className="mt-1.5 text-[12px] text-bad">{err}</p>}
    </Section>
  );
}

function QueryRow({ q, onChange }: { q: DiscoveryQueryDTO; onChange: () => void }) {
  const [label, setLabel] = useState(q.label);
  const [query, setQuery] = useState(q.query);
  const dirty = label !== q.label || query !== q.query;
  const save = async (enabled = q.enabled) => {
    await api(`/api/discovery-queries/${q.id}`, { method: "PATCH", json: { label, query, enabled } });
    onChange();
  };
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <Switch checked={q.enabled} onChange={(b) => save(b)} label={`Enable ${q.label}`} />
      <Input value={label} onChange={(e) => setLabel(e.target.value)} className="h-7 w-[170px] border-transparent bg-transparent px-1.5 text-[12.5px] hover:border-line" />
      <Input value={query} onChange={(e) => setQuery(e.target.value)} className="h-7 flex-1 border-transparent bg-transparent px-1.5 font-mono text-[11.5px] text-fg-2 hover:border-line" />
      <span className="tabular w-[90px] shrink-0 text-right font-mono text-[11px] text-faint" title={q.lastRunAt ? dateTime(q.lastRunAt) : "Never run"}>
        {q.lastRunAt ? `${q.lastFound ?? 0} · ${timeAgo(q.lastRunAt)}` : "never run"}
      </span>
      {dirty ? (
        <Button size="sm" variant="primary" onClick={() => save()}>
          Save
        </Button>
      ) : (
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          aria-label="Delete topic"
          onClick={async () => {
            if (!confirm(`Delete "${q.label}"?`)) return;
            await api(`/api/discovery-queries/${q.id}`, { method: "DELETE" });
            onChange();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function ProcessingSection({ initial, onSaved }: { initial: ProcessingSettings; onSaved: () => void }) {
  const s = useSaver("processing", initial, onSaved);
  const v = s.value;
  const [running, setRunning] = useState<string | null>(null);
  return (
    <Section title="Processing" description="After discovery, posts are triaged by Grok, transcribed, then broken down. Limits keep each run within serverless time limits; the rest carries over.">
      <div className="divide-y divide-line border-y border-line">
        <Toggle label="AI triage" hint="Grok scores relevance (0–100) and content type for new posts." checked={v.autoTriage} onChange={(b) => s.set("autoTriage", b)} />
        <Toggle label="Auto-transcribe" hint="Transcribe relevant videos automatically." checked={v.autoTranscribe} onChange={(b) => s.set("autoTranscribe", b)} />
        <Toggle label="Auto-analyze" hint="Generate the hook / body / CTA breakdown after transcription." checked={v.autoAnalyze} onChange={(b) => s.set("autoAnalyze", b)} />
      </div>
      <div className="mt-4 grid gap-5 md:grid-cols-3">
        <Field label="Triage per run">
          <NumberInput value={v.triagePerRun} onChange={(n) => s.set("triagePerRun", n)} />
        </Field>
        <Field label="Transcriptions per run">
          <NumberInput value={v.transcribePerRun} onChange={(n) => s.set("transcribePerRun", n)} />
        </Field>
        <Field label="Analyses per run">
          <NumberInput value={v.analyzePerRun} onChange={(n) => s.set("analyzePerRun", n)} />
        </Field>
        <Field label="Only auto-transcribe relevance ≥">
          <NumberInput value={v.transcribeMinRelevance} max={100} onChange={(n) => s.set("transcribeMinRelevance", n)} />
        </Field>
        <Field label="Skip videos longer than (min)" hint="Manual “Transcribe now” ignores this.">
          <NumberInput value={v.maxVideoMinutes} onChange={(n) => s.set("maxVideoMinutes", n)} />
        </Field>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={s.save} loading={s.saving} disabled={!s.dirty}>
          Save
        </Button>
        {s.msg && <span className={cn("text-[12px]", s.msg === "Saved" ? "text-ok" : "text-bad")}>{s.msg}</span>}
        <div className="ml-auto flex gap-2">
          {(["process", "refresh"] as const).map((job) => (
            <Button
              key={job}
              variant="outline"
              onClick={async () => {
                try {
                  await api("/api/jobs", { method: "POST", json: { job } });
                  setRunning(`${job === "process" ? "Processing queue" : "Metric refresh"} started — see Job history below.`);
                } catch (e) {
                  setRunning(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <Play className="h-3.5 w-3.5" />
              {job === "process" ? "Process queue now" : "Refresh metrics now"}
            </Button>
          ))}
        </div>
      </div>
      {running && <p className="mt-2 text-right text-[12px] text-muted">{running}</p>}
    </Section>
  );
}

function AdaptationSection({ initial, grok, model, onSaved }: { initial: AdaptationSettings; grok: boolean; model: string; onSaved: () => void }) {
  const s = useSaver("adaptation", initial, onSaved);
  const v = s.value;
  const configured = Boolean(initial.prompt?.trim());
  return (
    <Section
      id="adaptation"
      title="Brand adaptation"
      description="Your prompt for converting original scripts into scripts for your brand. It is sent to Grok together with the original transcript when you click “Adapt for my brand”. Nothing is pre-filled — the framework is yours."
    >
      <div className="mb-3 flex items-center gap-2">
        <Badge tone={configured ? "ok" : "warn"}>{configured ? "Prompt configured" : "Pending — add your prompt"}</Badge>
        {!grok && <Badge>Grok not connected</Badge>}
      </div>
      <Textarea
        value={v.prompt ?? ""}
        onChange={(e) => s.set("prompt", e.target.value || null)}
        rows={14}
        placeholder="Paste your brand adaptation prompt here."
        className="font-mono text-[12.5px]"
      />
      <p className="mt-2 text-[12px] leading-relaxed text-muted">
        Optional placeholders: <code className="font-mono text-fg-2">{"{{transcript}}"}</code> <code className="font-mono text-fg-2">{"{{post_text}}"}</code>{" "}
        <code className="font-mono text-fg-2">{"{{analysis}}"}</code> <code className="font-mono text-fg-2">{"{{creator}}"}</code>{" "}
        <code className="font-mono text-fg-2">{"{{post_url}}"}</code>. Without <code className="font-mono">{"{{transcript}}"}</code>, your prompt is the system message and the
        transcript is sent as the user message.
      </p>
      <div className="mt-4 grid gap-5 md:grid-cols-3">
        <Field label="Model override" hint={`Default: ${model} (XAI_ADAPTATION_MODEL)`}>
          <Input value={v.model ?? ""} onChange={(e) => s.set("model", e.target.value || null)} placeholder={model} className="font-mono text-[12px]" />
        </Field>
        <Field label="Temperature">
          <Input type="number" step={0.1} min={0} max={2} value={v.temperature} onChange={(e) => s.set("temperature", Number(e.target.value))} className="font-mono" />
        </Field>
      </div>
      <SaveRow {...s} />
    </Section>
  );
}

function JobsSection() {
  const { data, reload } = useApi<{ runs: JobRunDTO[] }>("/api/jobs");
  const [open, setOpen] = useState<string | null>(null);
  const running = data?.runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void reload(), 5000);
    return () => clearInterval(t);
  }, [running, reload]);

  const tone = (s: string) => (s === "succeeded" ? "ok" : s === "running" ? "warn" : s === "partial" ? "warn" : "bad");
  return (
    <Section title="Job history" description="Every scheduled and manual run, with its log. Daily runs are triggered by Vercel Cron (see vercel.json).">
      {!data ? (
        <Spinner />
      ) : !data.runs.length ? (
        <p className="text-[12.5px] text-muted">No runs yet.</p>
      ) : (
        <div className="divide-y divide-line rounded-lg border border-line">
          {data.runs.map((r) => {
            const stats = Object.entries(r.stats).filter(([, v]) => Number(v) > 0);
            return (
              <div key={r.id}>
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-surface/60">
                  <ChevronRight className={cn("h-3.5 w-3.5 text-faint transition-transform", open === r.id && "rotate-90")} />
                  <span className="w-[70px] font-mono text-[12px] text-fg">{r.job}</span>
                  <Badge tone={tone(r.status)}>{r.status}</Badge>
                  <span className="text-[11.5px] text-muted">{r.trigger}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-faint">{stats.map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(" · ")}</span>
                  <span className="text-[11.5px] text-muted" title={dateTime(r.startedAt)}>
                    {timeAgo(r.startedAt)}
                  </span>
                </button>
                {open === r.id && (
                  <div className="border-t border-line bg-surface/50 px-4 py-3">
                    {r.error && <p className="mb-2 text-[12px] text-bad">{r.error}</p>}
                    <ol className="max-h-[300px] space-y-0.5 overflow-y-auto font-mono text-[11px]">
                      {r.log.map((l, i) => (
                        <li key={i} className={cn(l.level === "error" ? "text-bad" : l.level === "warn" ? "text-warn" : "text-fg-2")}>
                          <span className="text-faint">{new Date(l.at).toLocaleTimeString()}</span> {l.message}
                        </li>
                      ))}
                      {!r.log.length && <li className="text-faint">No log entries.</li>}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
