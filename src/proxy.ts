import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, safeEqual, sessionToken } from "@/lib/session";

/**
 * Auth gate (Next.js 16 "proxy", formerly middleware).
 *  - APP_PASSWORD set: everything requires the password (login at /login).
 *  - APP_PASSWORD unset: open in development; in production every request is
 *    refused unless AUTH_DISABLED=true, so a dashboard that spends your API
 *    credits is never exposed by accident.
 *  - /api/cron/* is protected separately by CRON_SECRET.
 */

const PUBLIC_PREFIXES = ["/login", "/api/login", "/api/logout", "/api/cron/", "/api/health"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const password = process.env.APP_PASSWORD?.trim();
  const isApi = pathname.startsWith("/api/");

  if (!password) {
    if (process.env.NODE_ENV === "production" && process.env.AUTH_DISABLED !== "true") {
      const msg = "Set APP_PASSWORD in your hosting environment variables, then redeploy.";
      return isApi
        ? NextResponse.json({ error: msg }, { status: 503 })
        : new NextResponse(msg, { status: 503, headers: { "content-type": "text/plain" } });
    }
    return NextResponse.next();
  }

  const cookie = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (cookie && safeEqual(cookie, await sessionToken(password))) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
