import "server-only";
import { grokXSearch } from "@/lib/ai/xai";
import { extractStatusIds } from "@/lib/x/types";

/**
 * Discovery through Grok's X search tool. Grok finds candidate posts; we only
 * keep the status ids it cites and re-fetch every post from X so that
 * metrics, media and authorship come from X itself.
 */

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

const SHARED_RULES = (minLikes: number) => `
Rules:
- Only include posts that contain a native VIDEO (an ad, UGC clip, VSL, founder video, product demo, or a video creative breakdown).
- Only include posts that are clearly about direct-response marketing for e-commerce / DTC brands: ads, creatives, hooks, scripts, angles, UGC, VSLs, advertorials, creative strategy.
- Exclude generic marketing advice, motivational content, memes, crypto, politics and giveaways.
- Strongly prefer posts with at least ${minLikes} likes; rank by likes.
- Return up to 25 posts.
Respond with ONLY a JSON object of the form:
{"posts":[{"url":"https://x.com/<handle>/status/<id>","why":"<one short sentence>"}]}`;

export async function grokTopicSearch(topic: string, query: string, minLikes: number, lookbackDays = 7) {
  const now = new Date();
  const from = new Date(now.getTime() - lookbackDays * 86_400_000);
  const prompt = `Search X for high-engagement posts from the last ${lookbackDays} days about: ${topic}.
Useful search terms: ${query}
${SHARED_RULES(minLikes)}`;
  const res = await grokXSearch({ prompt, fromDate: isoDay(from), toDate: isoDay(now) });
  return { ids: extractStatusIds(`${res.text}\n${JSON.stringify(res.raw)}`), model: res.model };
}

export async function grokCreatorSearch(handles: string[], minLikes: number, lookbackDays = 7) {
  const now = new Date();
  const from = new Date(now.getTime() - lookbackDays * 86_400_000);
  const prompt = `Find the best-performing video posts from the last ${lookbackDays} days by these accounts: ${handles
    .map((h) => "@" + h)
    .join(", ")}.
${SHARED_RULES(minLikes)}`;
  const res = await grokXSearch({ prompt, fromDate: isoDay(from), toDate: isoDay(now), allowedHandles: handles });
  return { ids: extractStatusIds(`${res.text}\n${JSON.stringify(res.raw)}`), model: res.model };
}
