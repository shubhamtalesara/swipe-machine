import "server-only";
import { db } from "@/lib/db/client";
import type { NormalizedPost, NormalizedUser } from "@/lib/x/types";
import { pickAudioVariant, pickPlaybackVariant } from "@/lib/x/types";
import { blendRelevance, engagementRate, heuristicRelevance, rankScore } from "./scoring";

export interface IngestContext {
  source: "x_api_search" | "x_api_creator" | "grok_x_search" | "manual" | "refresh";
  query?: string | null;
  /** Ingest even if below the like threshold (manual adds, refreshes). */
  force?: boolean;
  minLikes: number;
}

export interface IngestResult {
  postId: string;
  status: "inserted" | "updated" | "skipped";
  reason?: string;
}

/** Insert or update a creator from a normalized user; returns creator id. */
export async function upsertCreator(u: NormalizedUser, source: "discovered" | "network" | "manual"): Promise<string> {
  const sql = db();
  // Match by X user id first, then by handle (manual adds may lack an id).
  const existing = await sql<{ id: string }[]>`
    select id from creators
    where (${u.xUserId}::text is not null and x_user_id = ${u.xUserId}) or lower(handle) = lower(${u.handle})
    order by (x_user_id = ${u.xUserId}) desc nulls last limit 1`;
  if (existing.length) {
    const id = existing[0].id;
    await sql`
      update creators set
        x_user_id = coalesce(${u.xUserId}, x_user_id),
        handle = ${u.handle},
        name = coalesce(${u.name}, name),
        profile_image_url = coalesce(${u.profileImageUrl}, profile_image_url),
        bio = coalesce(${u.bio}, bio),
        followers_count = coalesce(${u.followers}, followers_count),
        following_count = coalesce(${u.following}, following_count),
        verified = coalesce(${u.verified}, verified),
        updated_at = now()
      where id = ${id}`;
    return id;
  }
  const [row] = await sql<{ id: string }[]>`
    insert into creators (x_user_id, handle, name, profile_image_url, bio, followers_count, following_count, verified, source)
    values (${u.xUserId}, ${u.handle}, ${u.name}, ${u.profileImageUrl}, ${u.bio}, ${u.followers}, ${u.following}, ${u.verified}, ${source})
    returning id`;
  return row.id;
}

export async function ingestPost(p: NormalizedPost, ctx: IngestContext): Promise<IngestResult> {
  const sql = db();
  const hasVideo = p.videos.some((v) => v.type === "video");
  if (!hasVideo && !ctx.force) return { postId: p.id, status: "skipped", reason: "no video" };
  if (p.metrics.likes < ctx.minLikes && !ctx.force) return { postId: p.id, status: "skipped", reason: "below like threshold" };

  const creatorRows = await sql<{ id: string; is_excluded: boolean }[]>`
    select id, is_excluded from creators where lower(handle) = lower(${p.author.handle}) or x_user_id = ${p.author.xUserId ?? ""} limit 1`;
  if (creatorRows[0]?.is_excluded && !ctx.force) return { postId: p.id, status: "skipped", reason: "creator excluded" };

  const creatorId = await upsertCreator(p.author, ctx.source === "manual" ? "manual" : "discovered");

  const existing = await sql<{ ai_relevance: number | null; followers_count: number | null }[]>`
    select p.ai_relevance, c.followers_count from posts p left join creators c on c.id = p.creator_id where p.id = ${p.id}`;
  const followers = p.author.followers ?? existing[0]?.followers_count ?? null;

  const viewCount = p.metrics.views ?? p.videos.find((v) => v.viewCount)?.viewCount ?? null;
  const eng = {
    likes: p.metrics.likes,
    reposts: p.metrics.reposts,
    replies: p.metrics.replies,
    quotes: p.metrics.quotes,
    views: viewCount,
    followers,
  };
  const heuristic = heuristicRelevance(p.text, hasVideo);
  const relevance = blendRelevance(heuristic, existing[0]?.ai_relevance);
  const rank = rankScore(eng);
  const er = engagementRate(eng);
  const isNew = existing.length === 0;

  // Embed fallback lacks reposts/views; never overwrite richer data with zeros.
  const partial = p.source === "x_embed";

  await sql`
    insert into posts (
      id, creator_id, url, text, lang, published_at, like_count, repost_count, reply_count, quote_count,
      bookmark_count, view_count, has_video, quoted_post_id, heuristic_score, relevance_score, engagement_rate,
      rank_score, discovery_source, discovery_query, metrics_source, last_refreshed_at, raw
    ) values (
      ${p.id}, ${creatorId}, ${p.url}, ${p.text}, ${p.lang}, ${p.publishedAt}, ${p.metrics.likes}, ${p.metrics.reposts},
      ${p.metrics.replies}, ${p.metrics.quotes}, ${p.metrics.bookmarks}, ${viewCount}, ${hasVideo}, ${p.quotedPostId},
      ${heuristic}, ${relevance}, ${er}, ${rank}, ${ctx.source}, ${ctx.query ?? null}, ${p.source}, now(), null
    )
    on conflict (id) do update set
      creator_id = excluded.creator_id,
      url = excluded.url,
      text = case when excluded.text <> '' then excluded.text else posts.text end,
      like_count = greatest(posts.like_count, excluded.like_count),
      repost_count = ${partial ? sql`posts.repost_count` : sql`excluded.repost_count`},
      reply_count = greatest(posts.reply_count, excluded.reply_count),
      quote_count = ${partial ? sql`posts.quote_count` : sql`excluded.quote_count`},
      bookmark_count = coalesce(excluded.bookmark_count, posts.bookmark_count),
      view_count = coalesce(excluded.view_count, posts.view_count),
      has_video = posts.has_video or excluded.has_video,
      heuristic_score = excluded.heuristic_score,
      relevance_score = excluded.relevance_score,
      engagement_rate = coalesce(excluded.engagement_rate, posts.engagement_rate),
      rank_score = greatest(posts.rank_score, excluded.rank_score),
      metrics_source = case when posts.metrics_source = 'x_api' and excluded.metrics_source = 'x_embed' then posts.metrics_source else excluded.metrics_source end,
      last_refreshed_at = now(),
      updated_at = now()`;

  await sql`
    insert into post_metric_snapshots (post_id, like_count, repost_count, reply_count, quote_count, view_count, source)
    values (${p.id}, ${p.metrics.likes}, ${p.metrics.reposts}, ${p.metrics.replies}, ${p.metrics.quotes}, ${viewCount}, ${p.source})`;

  for (const [i, v] of p.videos.entries()) {
    const playback = pickPlaybackVariant(v.variants);
    const audio = pickAudioVariant(v.variants);
    const [video] = await sql<{ id: string }[]>`
      insert into videos (post_id, media_key, position, media_type, thumbnail_url, duration_ms, width, height, view_count,
                          variants, playback_url, audio_url)
      values (${p.id}, ${v.mediaKey}, ${i}, ${v.type}, ${v.thumbnailUrl}, ${v.durationMs}, ${v.width}, ${v.height},
              ${v.viewCount}, ${sql.json(v.variants as never)}, ${playback?.url ?? null}, ${audio?.url ?? null})
      on conflict (media_key) do update set
        thumbnail_url = coalesce(excluded.thumbnail_url, videos.thumbnail_url),
        duration_ms = coalesce(excluded.duration_ms, videos.duration_ms),
        view_count = coalesce(excluded.view_count, videos.view_count),
        variants = case when jsonb_array_length(excluded.variants) > 0 then excluded.variants else videos.variants end,
        playback_url = coalesce(excluded.playback_url, videos.playback_url),
        audio_url = coalesce(excluded.audio_url, videos.audio_url),
        updated_at = now()
      returning id`;
    if (v.type === "video") {
      await sql`
        insert into transcripts (video_id, post_id, status) values (${video.id}, ${p.id}, 'pending')
        on conflict (video_id) do nothing`;
    }
  }

  await sql`update creators set last_discovered_at = now() where id = ${creatorId}`;
  return { postId: p.id, status: isNew ? "inserted" : "updated" };
}

/** Recompute aggregate stats for creators (avg likes, engagement, relevance, post count). */
export async function recomputeCreatorStats(creatorIds?: string[]) {
  const sql = db();
  await sql`
    update creators c set
      post_count = s.n,
      avg_likes = s.avg_likes,
      avg_engagement_rate = s.avg_er,
      relevance_score = s.rel,
      updated_at = now()
    from (
      select creator_id, count(*)::int as n, avg(like_count) as avg_likes, avg(engagement_rate) as avg_er,
        coalesce(round(avg(relevance_score) filter (where rn <= 5)), 0)::int as rel
      from (select p.*, row_number() over (partition by creator_id order by relevance_score desc) rn
            from posts p where has_video) x
      group by creator_id
    ) s
    where s.creator_id = c.id
    ${creatorIds?.length ? sql`and c.id in ${sql(creatorIds)}` : sql``}`;
}

/**
 * Network discovery: handles mentioned or quoted in relevant posts become
 * candidate creators once enough distinct relevant creators point at them.
 */
export async function recordNetworkMentions(posts: NormalizedPost[], minRelevance: number) {
  const sql = db();
  const counts = new Map<string, Set<string>>();
  for (const p of posts) {
    if (heuristicRelevance(p.text, p.videos.length > 0) < minRelevance) continue;
    for (const h of p.mentions) {
      if (h.toLowerCase() === p.author.handle.toLowerCase()) continue;
      const set = counts.get(h.toLowerCase()) ?? new Set();
      set.add(p.author.handle.toLowerCase());
      counts.set(h.toLowerCase(), set);
    }
  }
  for (const [handle, set] of counts) {
    await sql`
      insert into creators (handle, source, network_mentions) values (${handle}, 'network', ${set.size})
      on conflict ((lower(handle))) do update set network_mentions = creators.network_mentions + ${set.size}, updated_at = now()`;
  }
  return counts.size;
}
