"use client";

import { Database } from "lucide-react";

const VARS: { name: string; purpose: string }[] = [
  { name: "DATABASE_URL", purpose: "Your database link. In Supabase: Connect → “Transaction pooler” → copy the link and put your database password in it." },
  { name: "APP_PASSWORD", purpose: "Any password you choose. You’ll type it to open the dashboard." },
  { name: "CRON_SECRET", purpose: "Any long random text. Lets the daily auto-refresh run." },
];

export function SetupScreen() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <Database className="mb-4 h-6 w-6 text-accent" />
      <h1 className="text-[22px] font-semibold tracking-tight">One step left: connect the database</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        Add these 3 environment variables in your hosting dashboard (Vercel → Project → Settings → Environment Variables), then redeploy. The
        app creates its own tables. API keys (xAI, Deepgram) are pasted later inside the app, under Settings.
      </p>
      <div className="mt-8 divide-y divide-line rounded-lg border border-line">
        {VARS.map((s) => (
          <div key={s.name} className="flex gap-4 px-4 py-3">
            <code className="w-[34%] shrink-0 break-words font-mono text-[12px] text-fg">{s.name}</code>
            <div className="text-[12.5px] leading-relaxed text-muted">{s.purpose}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
