import { describe, expect, it } from "vitest";
import { blendRelevance, engagementRate, heuristicRelevance, rankScore } from "@/lib/discovery/scoring";
import { buildFromQueries, normalizeTweetResponse } from "@/lib/x/api";
import { normalizeEmbedTweet } from "@/lib/x/embed";
import { extractStatusIds, parseHandle, parseStatusId, pickAudioVariant, pickPlaybackVariant } from "@/lib/x/types";
import { buildAdaptationMessages, renderTemplate } from "@/lib/adaptation/template";
import { parseJsonObject } from "@/lib/ai/provider";
import { formatTimestamp, transcriptForPrompt } from "@/lib/analysis/prompts";
import { embedResponse, xApiSearchResponse } from "./fixtures";

describe("X URL parsing", () => {
  it("parses the reference post URL", () => {
    expect(parseStatusId("https://x.com/csabisogor/status/2126413307280065001?s=19")).toBe("2126413307280065001");
    expect(parseStatusId("2126413307280065001")).toBe("2126413307280065001");
    expect(parseStatusId("https://example.com")).toBeNull();
  });
  it("extracts ids from free text / JSON citations", () => {
    const text = `{"posts":[{"url":"https://x.com/a/status/123456789"}]} see https://twitter.com/b/status/987654321 and x.com/i/web/status/555555555`;
    expect(extractStatusIds(text).sort()).toEqual(["123456789", "555555555", "987654321"]);
  });
  it("parses handles", () => {
    expect(parseHandle("@csabisogor")).toBe("csabisogor");
    expect(parseHandle("https://x.com/csabisogor")).toBe("csabisogor");
    expect(parseHandle("not a handle!")).toBeNull();
  });
});

describe("X API normalization", () => {
  const posts = normalizeTweetResponse(xApiSearchResponse as never);
  it("normalizes primary and quoted posts", () => {
    expect(posts.map((p) => p.id)).toEqual(["1900000000000000001", "1900000000000000002", "1900000000000000003"]);
  });
  it("maps metrics, author, video and strips the media t.co link", () => {
    const p = posts[0];
    expect(p.metrics).toEqual({ likes: 4200, reposts: 310, replies: 95, quotes: 40, bookmarks: 1800, views: 512000 });
    expect(p.text.endsWith("👇 @creativeguy")).toBe(true);
    expect(p.author.profileImageUrl).toContain("_400x400.jpg");
    expect(p.author.followers).toBe(21000);
    expect(p.videos[0].variants).toHaveLength(4);
    expect(p.mentions).toEqual(["creativeguy"]);
    expect(p.url).toBe("https://x.com/dtcfounder/status/1900000000000000001");
  });
  it("tracks quoted posts", () => {
    expect(posts[1].quotedPostId).toBe("1900000000000000003");
    expect(posts[1].videos).toHaveLength(0);
    expect(posts[2].videos).toHaveLength(1);
  });
  it("picks playback and audio variants", () => {
    const v = posts[0].videos[0].variants;
    expect(pickPlaybackVariant(v)?.url).toContain("high.mp4");
    expect(pickAudioVariant(v)?.url).toContain("low.mp4");
  });
});

describe("embed normalization", () => {
  it("normalizes the public embed payload with partial metrics", () => {
    const [p] = normalizeEmbedTweet(embedResponse as never);
    expect(p.source).toBe("x_embed");
    expect(p.metrics.likes).toBe(2300);
    expect(p.metrics.views).toBeNull();
    expect(p.text).toBe("Founder ad that did 3.1 ROAS");
    expect(p.videos[0].durationMs).toBe(61000);
  });
});

describe("scoring", () => {
  it("rewards DR creative language and penalizes noise", () => {
    const dr = heuristicRelevance("This UGC ad scaled to $40k/day on Meta ads. Hook breakdown + script", true);
    const noise = heuristicRelevance("gm! follow me for crypto airdrop giveaway", true);
    expect(dr).toBeGreaterThan(60);
    expect(noise).toBe(0);
  });
  it("blends AI relevance", () => {
    expect(blendRelevance(40, null)).toBe(40);
    expect(blendRelevance(40, 100)).toBe(85);
  });
  it("ranks by likes with breakout bonus", () => {
    const base = { reposts: 10, replies: 10, quotes: 0, views: null };
    const small = rankScore({ ...base, likes: 1000, followers: 2000 });
    const big = rankScore({ ...base, likes: 1000, followers: 2_000_000 });
    expect(small).toBeGreaterThan(big);
    expect(rankScore({ ...base, likes: 10000, followers: null })).toBeGreaterThan(rankScore({ ...base, likes: 1000, followers: null }));
    expect(engagementRate({ ...base, likes: 80, followers: 1000 })).toBeCloseTo(0.1);
    expect(engagementRate({ ...base, likes: 80, followers: null })).toBeNull();
  });
});

describe("creator query building", () => {
  it("splits from: queries under the length limit", () => {
    const handles = Array.from({ length: 60 }, (_, i) => `creator_handle_${i}`);
    const qs = buildFromQueries(handles, 200);
    expect(qs.length).toBeGreaterThan(1);
    for (const q of qs) expect(q.length).toBeLessThanOrEqual(200);
    expect(qs.join(" OR ").split("from:").length - 1).toBe(60);
  });
});

describe("adaptation templating", () => {
  it("fills placeholders and leaves unknown ones", () => {
    expect(renderTemplate("A {{ transcript }} B {{creator}} {{unknown}}", { transcript: "T", creator: "@c" })).toBe("A T B @c {{unknown}}");
  });
  it("sends the transcript separately when the template has no placeholder", () => {
    const m = buildAdaptationMessages("You are my brand writer.", { transcript: "hello" });
    expect(m).toHaveLength(2);
    expect(m[0].role).toBe("system");
    expect(m[1].content).toContain("hello");
    expect(buildAdaptationMessages("Rewrite: {{transcript}}", { transcript: "hi" })).toEqual([{ role: "user", content: "Rewrite: hi" }]);
  });
});

describe("model output parsing", () => {
  it("handles fences and prose", () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('Sure! {"a":2} hope that helps')).toEqual({ a: 2 });
    expect(() => parseJsonObject("nope")).toThrow();
  });
  it("formats timestamped transcripts", () => {
    expect(formatTimestamp(75.4)).toBe("1:15");
    expect(transcriptForPrompt("x", [{ start: 0, end: 2.5, speaker: "Speaker 1", text: "Hey" }])).toBe("[0:00-0:02] Speaker 1: Hey");
  });
});

describe("password session", () => {
  it("derives a stable token per password and compares safely", async () => {
    const { sessionToken, safeEqual } = await import("@/lib/session");
    const a = await sessionToken("hunter2");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await sessionToken("hunter2")).toBe(a);
    expect(await sessionToken("hunter3")).not.toBe(a);
    expect(safeEqual(a, a)).toBe(true);
    expect(safeEqual(a, a.slice(1))).toBe(false);
  });
});
