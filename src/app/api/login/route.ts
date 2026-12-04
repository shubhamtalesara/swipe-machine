import { connection, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, safeEqual, sessionToken } from "@/lib/session";

export async function POST(req: Request) {
  await connection();
  const password = process.env.APP_PASSWORD?.trim();
  if (!password) return NextResponse.json({ error: "APP_PASSWORD is not set." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  const given = typeof body.password === "string" ? body.password.trim() : "";
  // small fixed delay slows down password guessing
  await new Promise((r) => setTimeout(r, 400));
  const expected = await sessionToken(password);
  if (!given || !safeEqual(await sessionToken(given), expected)) {
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
