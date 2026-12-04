"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Input } from "@/components/ui";

export function LoginForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const rawNext = params.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.href = next;
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setMsg(data.error ?? "Could not sign in.");
    } catch {
      setMsg("Could not reach the server.");
    }
    setBusy(false);
  };

  return (
    <div className="w-full max-w-[320px]">
      <div className="mb-8 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded bg-accent font-mono text-[11px] font-bold text-accent-fg">SM</span>
        <span className="text-[15px] font-semibold tracking-tight">Swipe Machine</span>
      </div>
      <form onSubmit={signIn} className="space-y-3">
        <Input
          type="password"
          required
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoComplete="current-password"
        />
        <Button type="submit" variant="primary" loading={busy} className="w-full justify-center">
          Sign in
        </Button>
        {msg && <p className="text-[12.5px] text-muted">{msg}</p>}
      </form>
    </div>
  );
}
