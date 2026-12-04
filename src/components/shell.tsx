"use client";

import { Bookmark, Clapperboard, Loader2, Plus, RefreshCw, Search, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import type { JobRunDTO } from "@/lib/db/types";
import { cn, dateTime, timeAgo } from "@/lib/utils";
import { MetaProvider, useMeta } from "./meta-context";
import { SetupScreen } from "./setup-screen";
import { Button, Dialog, Input } from "./ui";

const NAV = [
  { href: "/", label: "Library", icon: Clapperboard },
  { href: "/saved", label: "Swipe file", icon: Bookmark },
  { href: "/creators", label: "Creators", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Shell({ children }: { children: ReactNode }) {
  return (
    <MetaProvider>
      <div className="flex min-h-screen">
        <Suspense fallback={<aside className="hidden w-[208px] shrink-0 border-r border-line md:block" />}>
          <Sidebar />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <Suspense fallback={<div className="h-14 border-b border-line" />}>
            <TopBar />
          </Suspense>
          <Gate>{children}</Gate>
        </div>
      </div>
    </MetaProvider>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const { error } = useMeta();
  if (error?.code === "db_not_configured") return <SetupScreen />;
  return <main className="min-w-0 flex-1">{children}</main>;
}

function Sidebar() {
  const pathname = usePathname();
  const { meta } = useMeta();
  return (
    <aside className="sticky top-0 hidden h-screen w-[208px] shrink-0 flex-col border-r border-line bg-bg px-3 py-4 md:flex">
      <Link href="/" className="mb-7 flex items-center gap-2 px-2">
        <span className="flex h-6 w-6 items-center justify-center rounded bg-accent font-mono text-[11px] font-bold text-accent-fg">SM</span>
        <span className="text-[14px] font-semibold tracking-tight">Swipe Machine</span>
      </Link>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" || pathname.startsWith("/creative") : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors",
                active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface hover:text-fg-2",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      {meta && (
        <div className="mt-auto space-y-3 px-2">
          <div className="grid grid-cols-2 gap-y-3">
            {[
              ["Creatives", meta.stats.posts],
              ["Creators", meta.stats.creators],
              ["Transcribed", meta.stats.transcribed],
              ["Saved", meta.stats.saved],
            ].map(([k, v]) => (
              <div key={k}>
                <div className="label">{k}</div>
                <div className="tabular mt-0.5 font-mono text-[15px] text-fg">{v}</div>
              </div>
            ))}
          </div>
          <div className="border-t border-line pt-3">
            <div className="label">Last discovery</div>
            <div className="mt-0.5 text-[12px] text-fg-2" title={dateTime(meta.stats.lastRunAt ?? meta.stats.lastDiscoveryAt)}>
              {meta.stats.lastRunAt || meta.stats.lastDiscoveryAt ? timeAgo(meta.stats.lastRunAt ?? meta.stats.lastDiscoveryAt) : "Never"}
            </div>
          </div>
          {meta.integrations.auth && (
            <form action="/auth/signout" method="post">
              <button className="cursor-pointer text-[12px] text-faint hover:text-fg-2">Sign out</button>
            </form>
          )}
        </div>
      )}
    </aside>
  );
}

function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = pathname === "/saved" ? "/saved" : "/";
    const next = new URLSearchParams(target === pathname ? params.toString() : "");
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    router.push(`${target}${next.size ? `?${next}` : ""}`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-bg/95 px-5 backdrop-blur">
      <form onSubmit={submit} className="relative w-full max-w-[460px]">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
        <Input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search posts, transcripts, creators…"
          className="pl-8.5 pr-12"
          aria-label="Search"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-faint">⌘K</kbd>
      </form>
      <div className="ml-auto flex items-center gap-2">
        <JobButton />
        <Button variant="outline" onClick={() => setAddOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add post
        </Button>
      </div>
      <AddPostDialog open={addOpen} onOpenChange={setAddOpen} />
    </header>
  );
}

/** Manual refresh: runs the daily job in the background and polls its status. */
function JobButton() {
  const { reload } = useMeta();
  const [state, setState] = useState<{ running: boolean; run?: JobRunDTO; error?: string }>({ running: false });
  const since = useRef<number>(0);

  const poll = useCallback(async () => {
    const { runs } = await api<{ runs: JobRunDTO[] }>("/api/jobs");
    const latest = runs.find((r) => r.job === "daily" && new Date(r.startedAt).getTime() >= since.current - 5000);
    if (latest && latest.status !== "running") {
      setState({ running: false, run: latest });
      await reload();
      window.dispatchEvent(new Event("swipe:refresh"));
      return true;
    }
    if (latest) setState({ running: true, run: latest });
    return false;
  }, [reload]);

  useEffect(() => {
    if (!state.running) return;
    const t = setInterval(() => {
      poll().catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [state.running, poll]);

  const start = async () => {
    since.current = Date.now();
    try {
      await api("/api/jobs", { method: "POST", json: { job: "daily" } });
      setState({ running: true });
    } catch (e) {
      setState({ running: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  const last = state.run;
  const label = state.running
    ? last?.log.at(-1)?.message.slice(0, 48) ?? "Starting discovery…"
    : state.error
      ? state.error.slice(0, 60)
      : last
        ? last.status === "succeeded"
          ? `Done · +${Number(last.stats.posts_inserted ?? 0)} new`
          : (last.error ?? last.log.find((l) => l.level === "error")?.message ?? last.status)
        : null;

  return (
    <div className="flex items-center gap-2">
      {label && (
        <span
          className={cn("hidden max-w-[280px] truncate text-[12px] lg:inline", state.error || (last && last.status !== "succeeded" && !state.running) ? "text-bad" : "text-muted")}
          title={state.error ?? last?.error ?? last?.log.find((l) => l.level === "error")?.message ?? undefined}
        >
          {label}
        </span>
      )}
      <Button variant="primary" onClick={start} disabled={state.running}>
        {state.running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        {state.running ? "Discovering" : "Run discovery"}
      </Button>
    </div>
  );
}

function AddPostDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const { reload } = useMeta();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/creatives", { method: "POST", json: { url } });
      onOpenChange(false);
      setUrl("");
      await reload();
      router.push(`/creative/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add a post" description="Paste an X post URL. It is fetched from X, stored, and queued for transcription.">
      <form onSubmit={submit} className="space-y-3">
        <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://x.com/handle/status/…" />
        {error && <p className="text-[12.5px] text-bad">{error}</p>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={busy} disabled={!url.trim()}>
            Add to library
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
