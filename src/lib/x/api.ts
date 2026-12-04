import "server-only";
import { env } from "@/lib/env";
import { fetchWithRetry } from "@/lib/http";
import type { NormalizedPost, NormalizedUser, NormalizedVideo } from "./types";
import { postUrl, upgradeProfileImage } from "./types";

/**
 * Official X API v2 client (https://docs.x.com/x-api).
 * Requires X_BEARER_TOKEN (app-only auth). Uses:
 *   GET /2/tweets/search/recent   — keyword + creator discovery (last 7 days)
 *   GET /2/tweets                 — hydrate / refresh metrics by id (≤100 per call)
 *   GET /2/users/by               — resolve handles to profiles (≤100 per call)
 */

const BASE = "https://api.x.com/2";

const TWEET_FIELDS = [
  "created_at",
  "public_metrics",
  "author_id",
  "entities",
  "lang",
  "attachments",
  "referenced_tweets",
  "note_tweet",
  "conversation_id",
].join(",");
const EXPANSIONS = [
  "author_id",
  "attachments.media_keys",
  "referenced_tweets.id",
  "referenced_tweets.id.author_id",
  "referenced_tweets.id.attachments.media_keys",
].join(",");
const MEDIA_FIELDS = "type,url,preview_image_url,duration_ms,height,width,variants,public_metrics";
const USER_FIELDS = "name,username,profile_image_url,description,public_metrics,verified";

export function xApiAvailable() {
  return Boolean(env.xBearerToken());
}

// ---- raw shapes (subset) ---------------------------------------------------
interface RawTweet {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  lang?: string;
  note_tweet?: { text: string };
  public_metrics?: {
    like_count: number;
    retweet_count: number;
    reply_count: number;
    quote_count: number;
    bookmark_count?: number;
    impression_count?: number;
  };
  attachments?: { media_keys?: string[] };
  referenced_tweets?: { type: "quoted" | "replied_to" | "retweeted"; id: string }[];
  entities?: { mentions?: { username: string }[]; urls?: { url: string; expanded_url?: string; media_key?: string }[] };
}
interface RawUser {
  id: string;
  username: string;
  name?: string;
  profile_image_url?: string;
  description?: string;
  verified?: boolean;
  public_metrics?: { followers_count: number; following_count: number };
}
interface RawMedia {
  media_key: string;
  type: "photo" | "video" | "animated_gif";
  preview_image_url?: string;
  url?: string;
  duration_ms?: number;
  width?: number;
  height?: number;
  variants?: { url: string; bit_rate?: number; content_type: string }[];
  public_metrics?: { view_count?: number };
}
export interface RawTweetResponse {
  data?: RawTweet[] | RawTweet;
  includes?: { users?: RawUser[]; media?: RawMedia[]; tweets?: RawTweet[] };
  meta?: { next_token?: string; result_count?: number };
  errors?: { detail?: string; title?: string }[];
}

async function xGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const token = env.xBearerToken();
  if (!token) throw new Error("X_BEARER_TOKEN is not configured");
  const qs = new URLSearchParams(params).toString();
  const res = await fetchWithRetry(
    `${BASE}${path}?${qs}`,
    { headers: { Authorization: `Bearer ${token}` } },
    { service: "X API", retries: 3, timeoutMs: 30_000, rateLimit: { key: "x-api", perMinute: 50 } },
  );
  return (await res.json()) as T;
}

// ---- normalization ---------------------------------------------------------
export function normalizeUser(u: RawUser): NormalizedUser {
  return {
    xUserId: u.id,
    handle: u.username,
    name: u.name ?? null,
    profileImageUrl: upgradeProfileImage(u.profile_image_url),
    bio: u.description ?? null,
    followers: u.public_metrics?.followers_count ?? null,
    following: u.public_metrics?.following_count ?? null,
    verified: u.verified ?? null,
  };
}

function normalizeMedia(m: RawMedia): NormalizedVideo | null {
  if (m.type !== "video" && m.type !== "animated_gif") return null;
  return {
    mediaKey: m.media_key,
    type: m.type,
    thumbnailUrl: m.preview_image_url ?? null,
    durationMs: m.duration_ms ?? null,
    width: m.width ?? null,
    height: m.height ?? null,
    viewCount: m.public_metrics?.view_count ?? null,
    variants: (m.variants ?? []).map((v) => ({ url: v.url, bitrate: v.bit_rate ?? null, contentType: v.content_type })),
  };
}

function cleanText(t: RawTweet, hasMedia: boolean) {
  let text = t.note_tweet?.text ?? t.text ?? "";
  if (hasMedia) {
    const mediaUrls = new Set((t.entities?.urls ?? []).filter((u) => u.media_key).map((u) => u.url));
    for (const u of mediaUrls) text = text.replace(u, "");
    text = text.replace(/\s*https:\/\/t\.co\/\w+\s*$/, "");
  }
  return text.trim();
}

/** Turn an API response into normalized posts — primary results AND expanded (quoted) tweets. */
export function normalizeTweetResponse(resp: RawTweetResponse): NormalizedPost[] {
  const primary = resp.data ? (Array.isArray(resp.data) ? resp.data : [resp.data]) : [];
  const included = resp.includes?.tweets ?? [];
  const users = new Map((resp.includes?.users ?? []).map((u) => [u.id, u]));
  const media = new Map((resp.includes?.media ?? []).map((m) => [m.media_key, m]));

  const seen = new Set<string>();
  const out: NormalizedPost[] = [];
  for (const t of [...primary, ...included]) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    const rawUser = t.author_id ? users.get(t.author_id) : undefined;
    if (!rawUser) continue;
    // Skip plain retweets: the original is what matters.
    if (t.referenced_tweets?.some((r) => r.type === "retweeted")) continue;

    const videos = (t.attachments?.media_keys ?? [])
      .map((k) => media.get(k))
      .filter((m): m is RawMedia => Boolean(m))
      .map(normalizeMedia)
      .filter((v): v is NormalizedVideo => Boolean(v));
    const pm = t.public_metrics;
    out.push({
      id: t.id,
      url: postUrl(rawUser.username, t.id),
      text: cleanText(t, (t.attachments?.media_keys ?? []).length > 0),
      lang: t.lang ?? null,
      publishedAt: t.created_at ?? null,
      metrics: {
        likes: pm?.like_count ?? 0,
        reposts: pm?.retweet_count ?? 0,
        replies: pm?.reply_count ?? 0,
        quotes: pm?.quote_count ?? 0,
        bookmarks: pm?.bookmark_count ?? null,
        views: pm?.impression_count ?? null,
      },
      author: normalizeUser(rawUser),
      videos,
      quotedPostId: t.referenced_tweets?.find((r) => r.type === "quoted")?.id ?? null,
      mentions: (t.entities?.mentions ?? []).map((m) => m.username),
      source: "x_api",
    });
  }
  return out;
}

// ---- endpoints -------------------------------------------------------------
export interface SearchOptions {
  maxPages?: number;
  maxResults?: number; // 10..100
  sortOrder?: "relevancy" | "recency";
  startTime?: string;
}

/**
 * Recent search. The caller's query is wrapped with filters so only original
 * video posts come back. Note: `min_faves` is not an API operator, so the
 * like threshold is applied after fetching.
 */
export async function searchRecent(query: string, opts: SearchOptions = {}): Promise<NormalizedPost[]> {
  const full = `(${query}) has:videos -is:retweet -is:reply`;
  const posts: NormalizedPost[] = [];
  let nextToken: string | undefined;
  const pages = opts.maxPages ?? env.xSearchMaxPages();
  for (let page = 0; page < pages; page++) {
    const params: Record<string, string> = {
      query: full,
      max_results: String(opts.maxResults ?? 100),
      sort_order: opts.sortOrder ?? "relevancy",
      "tweet.fields": TWEET_FIELDS,
      expansions: EXPANSIONS,
      "media.fields": MEDIA_FIELDS,
      "user.fields": USER_FIELDS,
    };
    if (opts.startTime) params.start_time = opts.startTime;
    if (nextToken) params.next_token = nextToken;
    const resp = await xGet<RawTweetResponse>("/tweets/search/recent", params);
    posts.push(...normalizeTweetResponse(resp));
    nextToken = resp.meta?.next_token;
    if (!nextToken) break;
  }
  return posts;
}

/** Hydrate posts by id (also used to refresh engagement metrics). */
export async function lookupPosts(ids: string[]): Promise<NormalizedPost[]> {
  const out: NormalizedPost[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const resp = await xGet<RawTweetResponse>("/tweets", {
      ids: chunk.join(","),
      "tweet.fields": TWEET_FIELDS,
      expansions: EXPANSIONS,
      "media.fields": MEDIA_FIELDS,
      "user.fields": USER_FIELDS,
    });
    out.push(...normalizeTweetResponse(resp));
  }
  return out;
}

export async function lookupUsers(handles: string[]): Promise<NormalizedUser[]> {
  const out: NormalizedUser[] = [];
  for (let i = 0; i < handles.length; i += 100) {
    const resp = await xGet<{ data?: RawUser[] }>("/users/by", {
      usernames: handles.slice(i, i + 100).join(","),
      "user.fields": USER_FIELDS,
    });
    out.push(...(resp.data ?? []).map(normalizeUser));
  }
  return out;
}

/** Build `(from:a OR from:b ...)` queries that stay under the X query length limit. */
export function buildFromQueries(handles: string[], maxLen = 400): string[] {
  const queries: string[] = [];
  let current: string[] = [];
  for (const h of handles) {
    const candidate = [...current, `from:${h}`].join(" OR ");
    if (candidate.length > maxLen && current.length) {
      queries.push(current.join(" OR "));
      current = [`from:${h}`];
    } else {
      current.push(`from:${h}`);
    }
  }
  if (current.length) queries.push(current.join(" OR "));
  return queries;
}
