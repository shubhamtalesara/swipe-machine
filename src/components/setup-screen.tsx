"use client";

import { Database } from "lucide-react";

const STEPS: { name: string; purpose: string; required?: boolean }[] = [
  { name: "DATABASE_URL", purpose: "Supabase Postgres connection string (Settings → Database → Connection string, transaction pooler).", required: true },
  { name: "X_BEARER_TOKEN", purpose: "Official X API v2 app token — keyword + creator discovery and full engagement metrics." },
  { name: "XAI_API_KEY", purpose: "Grok — X search discovery, AI triage, creative breakdowns and brand adaptation." },
  { name: "DEEPGRAM_API_KEY / OPENAI_API_KEY / GROQ_API_KEY", purpose: "Speech-to-text for video transcripts (Deepgram adds speaker separation)." },
  { name: "NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", purpose: "Supabase Auth sign-in (required in production)." },
  { name: "CRON_SECRET", purpose: "Protects the daily /api/cron/* endpoints called by Vercel Cron." },
];

export function SetupScreen() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <Database className="mb-4 h-6 w-6 text-accent" />
      <h1 className="text-[22px] font-semibold tracking-tight">Connect your database to start</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        Swipe Machine stores every discovered creative, transcript and analysis in Postgres. Nothing is shown until real data has been pulled
        from X — there is no demo content. Add these server-side environment variables, run <code className="font-mono text-fg-2">npm run db:migrate</code>, then restart.
      </p>
      <div className="mt-8 divide-y divide-line rounded-lg border border-line">
        {STEPS.map((s) => (
          <div key={s.name} className="flex gap-4 px-4 py-3">
            <code className="w-[46%] shrink-0 break-words font-mono text-[12px] text-fg">{s.name}</code>
            <div className="text-[12.5px] leading-relaxed text-muted">
              {s.required && <span className="mr-1.5 text-accent">Required.</span>}
              {s.purpose}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-6 text-[12.5px] text-muted">See README.md for the full setup guide.</p>
    </div>
  );
}
