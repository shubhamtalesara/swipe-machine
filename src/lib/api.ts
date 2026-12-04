import "server-only";
import { connection, NextResponse } from "next/server";
import { ZodError } from "zod";
import { DatabaseNotConfiguredError } from "@/lib/db/client";
import { AdaptationNotConfiguredError } from "@/lib/adaptation/service";
import { ProviderNotConfiguredError } from "@/lib/ai";
import { errorMessage } from "@/lib/http";
import { prepareRuntime } from "@/lib/runtime";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Wrap a route handler: consistent JSON errors, always request-time. */
export function handler<Ctx>(fn: (req: Request, ctx: Ctx) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx) => {
    await connection();
    try {
      await prepareRuntime();
      const out = await fn(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (err) {
      if (err instanceof ApiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      if (err instanceof ZodError) return NextResponse.json({ error: "Invalid request", issues: err.issues }, { status: 400 });
      if (err instanceof DatabaseNotConfiguredError)
        return NextResponse.json({ error: err.message, code: "db_not_configured" }, { status: 503 });
      if (err instanceof AdaptationNotConfiguredError)
        return NextResponse.json({ error: err.message, code: "adaptation_not_configured" }, { status: 409 });
      if (err instanceof ProviderNotConfiguredError)
        return NextResponse.json({ error: err.message, code: "provider_not_configured" }, { status: 503 });
      console.error(err);
      return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
    }
  };
}

export async function json<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
}

export function requireCronAuth(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new ApiError(503, "CRON_SECRET is not configured");
  if (req.headers.get("authorization") !== `Bearer ${secret}`) throw new ApiError(401, "Unauthorized");
}
