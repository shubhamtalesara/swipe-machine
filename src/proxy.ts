import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Auth gate (Next.js 16 "proxy", formerly middleware).
 *  - Supabase Auth when NEXT_PUBLIC_SUPABASE_URL / ANON_KEY are set; optional
 *    ALLOWED_EMAILS allow-list.
 *  - Without Supabase configured: open in development; in production every
 *    request is refused unless AUTH_DISABLED=true (prevents accidentally
 *    exposing a dashboard that spends your API credits).
 *  - /api/cron/* is protected separately by CRON_SECRET.
 */

const PUBLIC_PREFIXES = ["/login", "/auth/", "/api/cron/", "/api/health"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isApi = pathname.startsWith("/api/");

  if (!url || !anon) {
    if (process.env.NODE_ENV === "production" && process.env.AUTH_DISABLED !== "true") {
      const msg = "Authentication is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or AUTH_DISABLED=true for a private network).";
      return isApi
        ? NextResponse.json({ error: msg }, { status: 503 })
        : new NextResponse(msg, { status: 503, headers: { "content-type": "text/plain" } });
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user) {
    if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(login);
  }

  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length && !allowed.includes((user.email ?? "").toLowerCase())) {
    if (isApi) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "?error=not_allowed";
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
