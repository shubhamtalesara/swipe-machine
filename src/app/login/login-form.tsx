"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { supabaseBrowser } from "@/lib/auth/browser";

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(params.get("error") === "not_allowed" ? "This account is not on the allow-list." : null);
  const supabase = supabaseBrowser();
  const next = params.get("next") ?? "/";

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    if (password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg(error.message);
      else window.location.href = next;
    } else {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`, shouldCreateUser: false },
      });
      setMsg(error ? error.message : "Check your email for a sign-in link.");
    }
    setBusy(false);
  };

  return (
    <div className="w-full max-w-[340px]">
      <div className="mb-8 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded bg-accent font-mono text-[11px] font-bold text-accent-fg">SM</span>
        <span className="text-[15px] font-semibold tracking-tight">Swipe Machine</span>
      </div>
      {!supabase ? (
        <p className="text-[13px] leading-relaxed text-muted">
          Supabase Auth isn&apos;t configured. Set <code className="font-mono text-fg-2">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono text-fg-2">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
        </p>
      ) : (
        <form onSubmit={signIn} className="space-y-3">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@brand.com" autoComplete="email" />
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (leave empty for a magic link)" autoComplete="current-password" />
          <Button type="submit" variant="primary" loading={busy} className="w-full justify-center">
            {password ? "Sign in" : "Email me a sign-in link"}
          </Button>
          {msg && <p className="text-[12.5px] text-muted">{msg}</p>}
        </form>
      )}
    </div>
  );
}
