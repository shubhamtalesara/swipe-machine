/** Provider-agnostic shapes produced by every X data source. */

export interface NormalizedUser {
  xUserId: string | null;
  handle: string;
  name: string | null;
  profileImageUrl: string | null;
  bio: string | null;
  followers: number | null;
  following: number | null;
  verified: boolean | null;
}

export interface VideoVariant {
  url: string;
  bitrate: number | null;
  contentType: string;
}

export interface NormalizedVideo {
  mediaKey: string;
  type: "video" | "animated_gif";
  thumbnailUrl: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  viewCount: number | null;
  variants: VideoVariant[];
}

export interface NormalizedMetrics {
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number | null;
  views: number | null;
}

export interface NormalizedPost {
  id: string;
  url: string;
  text: string;
  lang: string | null;
  publishedAt: string | null;
  metrics: NormalizedMetrics;
  author: NormalizedUser;
  videos: NormalizedVideo[];
  quotedPostId: string | null;
  /** Handles mentioned in the post (used for creator network discovery). */
  mentions: string[];
  source: "x_api" | "x_embed";
  raw?: unknown;
}

export function postUrl(handle: string, id: string) {
  return `https://x.com/${handle}/status/${id}`;
}

/** Extract X status ids from any text: URLs, JSON, citations. */
export function extractStatusIds(input: string): string[] {
  const ids = new Set<string>();
  const re = /(?:x|twitter)\.com\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/(\d{5,25})/g;
  for (const m of input.matchAll(re)) ids.add(m[1]);
  return [...ids];
}

export function parseStatusId(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d{5,25}$/.test(trimmed)) return trimmed;
  return extractStatusIds(trimmed)[0] ?? null;
}

export function parseHandle(input: string): string | null {
  const t = input.trim().replace(/^@/, "");
  const fromUrl = t.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/);
  const h = fromUrl ? fromUrl[1] : t;
  return /^[A-Za-z0-9_]{1,15}$/.test(h) ? h : null;
}

/** Highest-quality progressive MP4 under ~2.5 Mbps for in-app playback. */
export function pickPlaybackVariant(variants: VideoVariant[]): VideoVariant | null {
  const mp4 = variants.filter((v) => v.contentType === "video/mp4").sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  if (!mp4.length) return null;
  return mp4.find((v) => (v.bitrate ?? 0) <= 2_500_000) ?? mp4[mp4.length - 1];
}

/** Smallest MP4 — enough audio fidelity for speech-to-text, cheapest to download. */
export function pickAudioVariant(variants: VideoVariant[]): VideoVariant | null {
  const mp4 = variants.filter((v) => v.contentType === "video/mp4").sort((a, b) => (a.bitrate ?? 0) - (b.bitrate ?? 0));
  return mp4[0] ?? null;
}

export function upgradeProfileImage(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/_normal(\.\w+)$/, "_400x400$1");
}
