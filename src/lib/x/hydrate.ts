import "server-only";
import { env } from "@/lib/env";
import { mapLimit } from "@/lib/http";
import { lookupPosts, xApiAvailable } from "./api";
import { embedLookup } from "./embed";
import type { NormalizedPost } from "./types";

export function hydrationAvailable() {
  return xApiAvailable() || env.xEmbedFallback();
}

export function hydrationSourceLabel() {
  if (xApiAvailable()) return "X API v2";
  if (env.xEmbedFallback()) return "X embed endpoint (limited metrics)";
  return null;
}

/** Fetch full post objects (metrics + media) for a list of status ids. */
export async function hydratePosts(ids: string[]): Promise<NormalizedPost[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  if (xApiAvailable()) return lookupPosts(unique);
  if (env.xEmbedFallback()) {
    const errors: unknown[] = [];
    const results = await mapLimit(unique, 4, async (id) => {
      try {
        return await embedLookup(id);
      } catch (err) {
        errors.push(err);
        return [];
      }
    });
    // Surface network/access failures instead of reporting "not found".
    if (errors.length === unique.length) throw errors[0];
    return results.flat();
  }
  throw new Error("No X data source configured. Set X_BEARER_TOKEN (recommended) or enable X_EMBED_FALLBACK.");
}
