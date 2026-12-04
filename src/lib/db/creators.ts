import "server-only";
import { db } from "./client";
import type { CreatorDTO } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapCreator(r: any): CreatorDTO {
  const iso = (d: any) => (d ? new Date(d).toISOString() : null);
  return {
    id: r.id,
    xUserId: r.x_user_id,
    handle: r.handle,
    name: r.name,
    profileImageUrl: r.profile_image_url,
    bio: r.bio,
    followers: r.followers_count,
    verified: r.verified,
    source: r.source,
    isFollowed: r.is_followed,
    isPrioritized: r.is_prioritized,
    isExcluded: r.is_excluded,
    relevance: r.relevance_score,
    avgLikes: r.avg_likes === null ? null : Number(r.avg_likes),
    avgEngagementRate: r.avg_engagement_rate === null ? null : Number(r.avg_engagement_rate),
    postCount: r.post_count,
    networkMentions: r.network_mentions,
    lastDiscoveredAt: iso(r.last_discovered_at),
    lastPulledAt: iso(r.last_pulled_at),
    createdAt: iso(r.created_at)!,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export type CreatorView = "all" | "followed" | "suggested" | "excluded";
export type CreatorSort = "relevance" | "avg_likes" | "posts" | "followers" | "recent";

const CREATOR_SORTS: Record<CreatorSort, string> = {
  relevance: "relevance_score desc, avg_likes desc nulls last",
  avg_likes: "avg_likes desc nulls last",
  posts: "post_count desc",
  followers: "followers_count desc nulls last",
  recent: "last_discovered_at desc nulls last",
};

export async function listCreators(opts: { view?: CreatorView; q?: string; sort?: CreatorSort; limit?: number }) {
  const sql = db();
  const view = opts.view ?? "all";
  const like = opts.q ? `%${opts.q.replace(/^@/, "")}%` : null;
  const rows = await sql`
    select * from creators
    where true
    ${view === "all" ? sql`and not is_excluded and source <> 'network'` : sql``}
    ${view === "followed" ? sql`and (is_followed or is_prioritized) and not is_excluded` : sql``}
    ${view === "suggested" ? sql`and source = 'network' and not is_excluded and not is_followed` : sql``}
    ${view === "excluded" ? sql`and is_excluded` : sql``}
    ${like ? sql`and (handle ilike ${like} or name ilike ${like} or bio ilike ${like})` : sql``}
    order by is_prioritized desc, ${sql.unsafe(CREATOR_SORTS[opts.sort ?? "relevance"] ?? CREATOR_SORTS.relevance)}
    ${view === "suggested" ? sql`, network_mentions desc` : sql``}
    limit ${opts.limit ?? 300}`;
  return rows.map(mapCreator);
}

export async function getCreatorByHandle(handle: string) {
  const rows = await db()`select * from creators where lower(handle) = lower(${handle})`;
  return rows[0] ? mapCreator(rows[0]) : null;
}

export async function updateCreatorFlags(
  id: string,
  flags: Partial<{ isFollowed: boolean; isPrioritized: boolean; isExcluded: boolean }>,
) {
  const sql = db();
  const [row] = await sql`
    update creators set
      is_followed = coalesce(${flags.isFollowed ?? null}, is_followed),
      is_prioritized = coalesce(${flags.isPrioritized ?? null}, is_prioritized),
      is_excluded = coalesce(${flags.isExcluded ?? null}, is_excluded),
      updated_at = now()
    where id = ${id} returning *`;
  return row ? mapCreator(row) : null;
}

export async function creatorOptions() {
  return db()<{ handle: string; n: number }[]>`
    select c.handle, count(p.id)::int as n from creators c join posts p on p.creator_id = c.id
    where p.has_video and not c.is_excluded group by c.handle order by n desc, c.handle limit 500`;
}
