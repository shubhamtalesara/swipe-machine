import "server-only";
import { db } from "./client";
import type {
  AdaptationDTO,
  AnalysisDTO,
  CreativeCardDTO,
  CreativeDetailDTO,
  LibraryFilters,
  MetricSnapshotDTO,
  TranscriptDTO,
  VideoDTO,
} from "./types";

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);

/* eslint-disable @typescript-eslint/no-explicit-any */
export function mapCard(r: any): CreativeCardDTO {
  return {
    id: r.id,
    url: r.url,
    text: r.text,
    publishedAt: iso(r.published_at),
    discoveredAt: iso(r.discovered_at)!,
    likes: r.like_count,
    reposts: r.repost_count,
    replies: r.reply_count,
    quotes: r.quote_count,
    views: r.view_count ?? null,
    relevance: r.relevance_score,
    rankScore: Number(r.rank_score),
    engagementRate: r.engagement_rate === null ? null : Number(r.engagement_rate),
    contentType: r.content_type,
    triageStatus: r.triage_status,
    metricsSource: r.metrics_source,
    discoverySource: r.discovery_source,
    creator: r.c_id
      ? {
          id: r.c_id,
          handle: r.c_handle,
          name: r.c_name,
          profileImageUrl: r.c_profile_image_url,
          followers: r.c_followers_count,
          verified: r.c_verified,
        }
      : null,
    video: r.v_id
      ? {
          id: r.v_id,
          mediaKey: r.v_media_key,
          mediaType: r.v_media_type,
          thumbnailUrl: r.v_thumbnail_url,
          playbackUrl: r.v_playback_url,
          durationMs: r.v_duration_ms,
          width: r.v_width,
          height: r.v_height,
          viewCount: r.v_view_count,
        }
      : null,
    transcriptStatus: r.t_status ?? null,
    hasAnalysis: Boolean(r.has_analysis),
    saved: Boolean(r.is_saved),
  };
}

function mapVideo(v: any): VideoDTO {
  return {
    id: v.id,
    mediaKey: v.media_key,
    mediaType: v.media_type,
    thumbnailUrl: v.thumbnail_url,
    playbackUrl: v.playback_url,
    durationMs: v.duration_ms,
    width: v.width,
    height: v.height,
    viewCount: v.view_count,
  };
}

export function mapTranscript(t: any): TranscriptDTO {
  return {
    id: t.id,
    videoId: t.video_id,
    status: t.status,
    provider: t.provider,
    model: t.model,
    language: t.language,
    text: t.text,
    segments: t.segments,
    speakerCount: t.speaker_count,
    error: t.error,
    attempts: t.attempts,
    completedAt: iso(t.completed_at),
  };
}

export function mapAnalysis(a: any): AnalysisDTO {
  return {
    id: a.id,
    status: a.status,
    provider: a.provider,
    model: a.model,
    result: a.result,
    error: a.error,
    createdAt: iso(a.created_at)!,
  };
}

export function mapAdaptation(a: any): AdaptationDTO {
  return {
    id: a.id,
    status: a.status,
    provider: a.provider,
    model: a.model,
    sourceText: a.source_text,
    adaptedText: a.adapted_text,
    editedText: a.edited_text,
    title: a.title,
    error: a.error,
    createdAt: iso(a.created_at)!,
    updatedAt: iso(a.updated_at)!,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const SORTS: Record<string, string> = {
  rank: "p.rank_score desc",
  likes: "p.like_count desc",
  views: "coalesce(p.view_count, v.view_count) desc nulls last",
  reposts: "p.repost_count desc",
  discovered: "p.discovered_at desc",
  published: "p.published_at desc nulls last",
  relevance: "p.relevance_score desc, p.like_count desc",
};

function cardSelect() {
  const sql = db();
  return sql`
    select p.*,
      c.id as c_id, c.handle as c_handle, c.name as c_name, c.profile_image_url as c_profile_image_url,
      c.followers_count as c_followers_count, c.verified as c_verified,
      v.id as v_id, v.media_key as v_media_key, v.media_type as v_media_type, v.thumbnail_url as v_thumbnail_url,
      v.playback_url as v_playback_url, v.duration_ms as v_duration_ms, v.width as v_width, v.height as v_height,
      v.view_count as v_view_count,
      t.status as t_status,
      exists (select 1 from analyses a where a.post_id = p.id and a.status = 'completed') as has_analysis,
      (s.post_id is not null) as is_saved
    from posts p
    left join creators c on c.id = p.creator_id
    left join lateral (select * from videos vv where vv.post_id = p.id order by vv.position limit 1) v on true
    left join transcripts t on t.video_id = v.id
    left join saved_items s on s.post_id = p.id
  `;
}

export async function listCreatives(f: LibraryFilters): Promise<{ items: CreativeCardDTO[]; total: number }> {
  const sql = db();
  const q = f.q?.trim();
  const like = q ? `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%` : null;
  const where = sql`
    where p.has_video = true
    ${f.includeHidden ? sql`` : sql`and p.is_hidden = false and coalesce(c.is_excluded, false) = false`}
    ${like ? sql`and (p.text ilike ${like} or c.handle ilike ${like} or c.name ilike ${like}
                    or exists (select 1 from transcripts tt where tt.post_id = p.id and tt.text ilike ${like}))` : sql``}
    ${f.creator ? sql`and lower(c.handle) = lower(${f.creator.replace(/^@/, "")})` : sql``}
    ${f.contentType ? sql`and p.content_type = ${f.contentType}` : sql``}
    ${f.minLikes ? sql`and p.like_count >= ${f.minLikes}` : sql``}
    ${f.minRelevance ? sql`and p.relevance_score >= ${f.minRelevance}` : sql``}
    ${f.from ? sql`and p.published_at >= ${f.from}::date` : sql``}
    ${f.to ? sql`and p.published_at < (${f.to}::date + interval '1 day')` : sql``}
    ${f.savedOnly ? sql`and s.post_id is not null` : sql``}
    ${f.collectionId ? sql`and exists (select 1 from collection_items ci where ci.post_id = p.id and ci.collection_id = ${f.collectionId})` : sql``}
    ${f.transcript === "completed" ? sql`and t.status = 'completed'` : sql``}
    ${f.transcript === "pending" ? sql`and (t.status is null or t.status in ('pending','processing'))` : sql``}
    ${f.transcript === "failed" ? sql`and t.status in ('failed','unavailable','no_speech')` : sql``}
  `;
  const order = SORTS[f.sort ?? "rank"] ?? SORTS.rank;
  const limit = Math.min(Math.max(f.limit ?? 48, 1), 200);
  const offset = Math.max(f.offset ?? 0, 0);

  const [rows, count] = await Promise.all([
    sql`${cardSelect()} ${where} order by ${sql.unsafe(order)}, p.id desc limit ${limit} offset ${offset}`,
    sql<{ n: number }[]>`select count(*)::int as n from posts p
      left join creators c on c.id = p.creator_id
      left join lateral (select * from videos vv where vv.post_id = p.id order by vv.position limit 1) v on true
      left join transcripts t on t.video_id = v.id
      left join saved_items s on s.post_id = p.id ${where}`,
  ]);
  return { items: rows.map(mapCard), total: count[0]?.n ?? 0 };
}

export async function getCreative(id: string): Promise<CreativeDetailDTO | null> {
  const sql = db();
  const rows = await sql`${cardSelect()} where p.id = ${id}`;
  if (!rows.length) return null;
  const r = rows[0];
  const [videos, transcripts, analyses, adaptations, snapshots, saved, colls, bio] = await Promise.all([
    sql`select * from videos where post_id = ${id} order by position`,
    sql`select * from transcripts where post_id = ${id} order by created_at`,
    sql`select * from analyses where post_id = ${id} order by created_at desc limit 1`,
    sql`select * from adaptations where post_id = ${id} order by created_at desc`,
    sql`select captured_at, like_count, repost_count, reply_count, view_count from post_metric_snapshots
        where post_id = ${id} order by captured_at`,
    sql`select * from saved_items where post_id = ${id}`,
    sql<{ collection_id: string }[]>`select collection_id from collection_items where post_id = ${id}`,
    r.creator_id ? sql<{ bio: string | null }[]>`select bio from creators where id = ${r.creator_id}` : Promise.resolve([]),
  ]);
  const card = mapCard(r);
  return {
    ...card,
    lang: r.lang,
    bookmarks: r.bookmark_count,
    heuristicScore: r.heuristic_score,
    aiRelevance: r.ai_relevance,
    triageReason: r.triage_reason,
    discoveryQuery: r.discovery_query,
    lastRefreshedAt: iso(r.last_refreshed_at),
    quotedPostId: r.quoted_post_id,
    creatorBio: (bio as { bio: string | null }[])[0]?.bio ?? null,
    videos: videos.map(mapVideo),
    transcripts: transcripts.map(mapTranscript),
    analysis: analyses[0] ? mapAnalysis(analyses[0]) : null,
    adaptations: adaptations.map(mapAdaptation),
    snapshots: snapshots.map(
      (s): MetricSnapshotDTO => ({
        capturedAt: iso(s.captured_at)!,
        likes: s.like_count,
        reposts: s.repost_count,
        replies: s.reply_count,
        views: s.view_count,
      }),
    ),
    savedInfo: saved[0]
      ? {
          notes: saved[0].notes,
          tags: saved[0].tags ?? [],
          savedAt: iso(saved[0].saved_at)!,
          collectionIds: colls.map((c) => c.collection_id),
        }
      : null,
  };
}

export async function setPostHidden(id: string, hidden: boolean) {
  await db()`update posts set is_hidden = ${hidden}, updated_at = now() where id = ${id}`;
}

export async function libraryStats() {
  const sql = db();
  const [row] = await sql<
    { posts: number; creators: number; transcribed: number; saved: number; last_discovery: Date | null; last_run: Date | null }[]
  >`
    select
      (select count(*)::int from posts where has_video) as posts,
      (select count(*)::int from creators where not is_excluded) as creators,
      (select count(*)::int from transcripts where status = 'completed') as transcribed,
      (select count(*)::int from saved_items) as saved,
      (select max(discovered_at) from posts) as last_discovery,
      (select max(finished_at) from job_runs where job in ('daily','discover') and status in ('succeeded','partial')
         and stats ? 'posts_seen') as last_run`;
  return {
    posts: row.posts,
    creators: row.creators,
    transcribed: row.transcribed,
    saved: row.saved,
    lastDiscoveryAt: iso(row.last_discovery),
    lastRunAt: iso(row.last_run),
  };
}
export type LibraryStats = Awaited<ReturnType<typeof libraryStats>>;
