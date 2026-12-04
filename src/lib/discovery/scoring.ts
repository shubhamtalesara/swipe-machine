/**
 * Pure scoring functions (no I/O) — unit tested in tests/scoring.test.ts.
 *
 * relevance_score (0–100): how much a post is about DTC direct-response creative.
 *   heuristic lexicon score, blended with Grok triage when available.
 * rank_score: engagement strength. Likes dominate, with reposts, replies,
 *   views and engagement relative to the creator's audience as modifiers.
 */

const STRONG_TERMS: [RegExp, number][] = [
  [/\bugc\b/i, 18],
  [/\b(ad|ads) creative(s)?\b/i, 18],
  [/\bwinning (ad|ads|creative|creatives|hook|hooks)\b/i, 18],
  [/\b(facebook|meta|fb|tiktok|youtube) ads?\b/i, 14],
  [/\bdirect[- ]response\b/i, 16],
  [/\bvsl\b|video sales letter/i, 16],
  [/\badvertorial/i, 14],
  [/\bhook(s)?\b/i, 10],
  [/\bad script|script(s)?\b/i, 10],
  [/\bcreative (strategy|strategist|breakdown|testing|test)\b/i, 14],
  [/\b(dtc|d2c|ecom|e-?commerce|shopify|amazon fba|tiktok shop)\b/i, 12],
  [/\broas\b|\bcpa\b|\bctr\b|\bcac\b|\bcpm\b|hook rate|thumb ?stop/i, 12],
  [/\b(media buyer|media buying|ad spend|spent \$|scaled (to|this)|scaling)\b/i, 10],
  [/\b(angle|angles|offer|unique mechanism|pain point|testimonial|founder[- ]led)\b/i, 8],
  [/\bthis ad\b|\bthe ad\b|\bour ad\b|\brunning (this|ads)\b/i, 10],
  [/\b(conversion|converting|converts|cvr)\b/i, 6],
  [/\b(brand|product|launch)\b/i, 4],
  [/\$\d[\d,.]*\s?(k|m|mm|million)?\b/i, 4],
];

const NEGATIVE_TERMS: [RegExp, number][] = [
  [/\b(crypto|bitcoin|btc|eth|memecoin|nft|airdrop|solana)\b/i, 25],
  [/\b(giveaway|follow (me|for)|retweet to win)\b/i, 20],
  [/\b(election|trump|biden|democrat|republican)\b/i, 25],
  [/\b(onlyfans|nsfw)\b/i, 40],
  [/\b(motivation|grindset|mindset monday)\b/i, 8],
];

export function heuristicRelevance(text: string, hasVideo: boolean): number {
  let score = 0;
  for (const [re, w] of STRONG_TERMS) if (re.test(text)) score += w;
  for (const [re, w] of NEGATIVE_TERMS) if (re.test(text)) score -= w;
  if (hasVideo) score += 12;
  return clamp(Math.round(score), 0, 100);
}

/** Blend heuristic with AI relevance (AI dominates when present). */
export function blendRelevance(heuristic: number, ai: number | null | undefined): number {
  if (ai === null || ai === undefined) return heuristic;
  return clamp(Math.round(0.25 * heuristic + 0.75 * ai), 0, 100);
}

export interface EngagementInput {
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  views: number | null;
  followers: number | null;
}

export function engagementRate(e: EngagementInput): number | null {
  if (!e.followers || e.followers <= 0) return null;
  return (e.likes + e.reposts + e.replies + e.quotes) / e.followers;
}

/**
 * Ranking score. log scale so 5k vs 50k likes is meaningful without drowning
 * everything else. Breakout bonus rewards posts that outperform the audience.
 */
export function rankScore(e: EngagementInput): number {
  const l = Math.log10(e.likes + 1);
  const r = Math.log10(e.reposts + 1);
  const c = Math.log10(e.replies + e.quotes + 1);
  const v = e.views ? Math.log10(e.views + 1) : 0;
  const ratio = e.followers && e.followers > 0 ? e.likes / e.followers : null;
  const breakout = ratio === null ? 0 : clamp(Math.log10(ratio * 100 + 1), 0, 2); // 0..2
  return round2(l * 10 + r * 3 + c * 2 + v * 1.5 + breakout * 4);
}

/** Creator-level relevance from their discovered posts. */
export function creatorRelevance(postScores: number[]): number {
  if (!postScores.length) return 0;
  const top = [...postScores].sort((a, b) => b - a).slice(0, 5);
  return Math.round(top.reduce((s, x) => s + x, 0) / top.length);
}

function clamp(x: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, x));
}
function round2(x: number) {
  return Math.round(x * 100) / 100;
}
