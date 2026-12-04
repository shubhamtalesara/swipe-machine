import "server-only";
import { fetchWithRetry, HttpError } from "@/lib/http";
import type { NormalizedPost, NormalizedVideo } from "./types";
import { postUrl, upgradeProfileImage } from "./types";

/**
 * Fallback hydration through the public embed endpoint that powers X's own
 * embedded-post widget (the same endpoint used by Vercel's `react-tweet`).
 *
 * It needs no credentials but returns fewer fields than the official API:
 * likes + reply count + media are available; reposts, views and follower
 * counts are NOT. Only used for individual post hydration when no
 * X_BEARER_TOKEN is configured; disable with X_EMBED_FALLBACK=false.
 */

function embedToken(id: string) {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

interface EmbedMedia {
  type: "photo" | "video" | "animated_gif";
  media_key?: string;
  id_str?: string;
  media_url_https?: string;
  original_info?: { width?: number; height?: number };
  video_info?: { duration_millis?: number; variants?: { bitrate?: number; content_type: string; url: string }[] };
}
interface EmbedTweet {
  __typename?: string;
  id_str: string;
  text: string;
  lang?: string;
  created_at?: string;
  favorite_count?: number;
  conversation_count?: number;
  user: {
    id_str: string;
    name: string;
    screen_name: string;
    profile_image_url_https?: string;
    verified?: boolean;
    is_blue_verified?: boolean;
  };
  entities?: { user_mentions?: { screen_name: string }[]; urls?: { url: string }[]; media?: { url: string }[] };
  mediaDetails?: EmbedMedia[];
  quoted_tweet?: EmbedTweet;
}

export function normalizeEmbedTweet(t: EmbedTweet): NormalizedPost[] {
  const videos: NormalizedVideo[] = (t.mediaDetails ?? [])
    .filter((m) => m.type === "video" || m.type === "animated_gif")
    .map((m, i) => ({
      mediaKey: m.media_key ?? (m.id_str ? `7_${m.id_str}` : `${t.id_str}_${i}`),
      type: m.type === "animated_gif" ? "animated_gif" : "video",
      thumbnailUrl: m.media_url_https ?? null,
      durationMs: m.video_info?.duration_millis ?? null,
      width: m.original_info?.width ?? null,
      height: m.original_info?.height ?? null,
      viewCount: null,
      variants: (m.video_info?.variants ?? []).map((v) => ({ url: v.url, bitrate: v.bitrate ?? null, contentType: v.content_type })),
    }));

  let text = t.text ?? "";
  for (const m of t.entities?.media ?? []) text = text.replace(m.url, "");
  text = text.trim();

  const post: NormalizedPost = {
    id: t.id_str,
    url: postUrl(t.user.screen_name, t.id_str),
    text,
    lang: t.lang ?? null,
    publishedAt: t.created_at ? new Date(t.created_at).toISOString() : null,
    metrics: {
      likes: t.favorite_count ?? 0,
      reposts: 0,
      replies: t.conversation_count ?? 0,
      quotes: 0,
      bookmarks: null,
      views: null,
    },
    author: {
      xUserId: t.user.id_str,
      handle: t.user.screen_name,
      name: t.user.name,
      profileImageUrl: upgradeProfileImage(t.user.profile_image_url_https),
      bio: null,
      followers: null,
      following: null,
      verified: t.user.verified || t.user.is_blue_verified || null,
    },
    videos,
    quotedPostId: t.quoted_tweet?.id_str ?? null,
    mentions: (t.entities?.user_mentions ?? []).map((m) => m.screen_name),
    source: "x_embed",
  };
  return t.quoted_tweet ? [post, ...normalizeEmbedTweet(t.quoted_tweet)] : [post];
}

export async function embedLookup(id: string): Promise<NormalizedPost[]> {
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${embedToken(id)}`;
  try {
    const res = await fetchWithRetry(url, { headers: { Accept: "application/json" } }, {
      service: "X embed",
      retries: 2,
      timeoutMs: 20_000,
      rateLimit: { key: "x-embed", perMinute: 60 },
    });
    const text = await res.text();
    if (!text) return [];
    const data = JSON.parse(text) as EmbedTweet;
    if (!data?.id_str || data.__typename === "TweetTombstone") return [];
    return normalizeEmbedTweet(data);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return [];
    throw err;
  }
}
