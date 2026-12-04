/**
 * Pipeline integration test against a real Postgres.
 * Runs only when TEST_DATABASE_URL is set; it creates (and drops) its own schema-less
 * fresh database state by truncating tables — never point it at production.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizeTweetResponse } from "@/lib/x/api";
import { xApiSearchResponse } from "./fixtures";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("ingest → library pipeline", () => {
  let mod: {
    ingest: typeof import("@/lib/discovery/ingest");
    posts: typeof import("@/lib/db/posts");
    library: typeof import("@/lib/db/library");
    creators: typeof import("@/lib/db/creators");
    db: typeof import("@/lib/db/client");
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    mod = {
      ingest: await import("@/lib/discovery/ingest"),
      posts: await import("@/lib/db/posts"),
      library: await import("@/lib/db/library"),
      creators: await import("@/lib/db/creators"),
      db: await import("@/lib/db/client"),
    };
    const sql = mod.db.db();
    await sql`truncate posts, creators, saved_items, collection_items, job_runs, settings cascade`;
  });
  afterAll(async () => {
    await mod.db.db().end();
  });

  it("ingests video posts above the threshold, keeps quoted videos, dedupes", async () => {
    const all = normalizeTweetResponse(xApiSearchResponse as never);
    const ctx = { source: "x_api_search" as const, query: "test", minLikes: 500 };
    const results = [];
    for (const p of all) results.push(await mod.ingest.ingestPost(p, ctx));
    expect(results.map((r) => r.status)).toEqual(["inserted", "skipped", "skipped"]);
    // the quoting post has 9000 likes; engine ingests the quoted video with force
    const quoted = all.find((p) => p.id === "1900000000000000003")!;
    expect((await mod.ingest.ingestPost(quoted, { ...ctx, force: true })).status).toBe("inserted");
    // re-ingest = update, no duplicates
    expect((await mod.ingest.ingestPost(all[0], ctx)).status).toBe("updated");
    const sql = mod.db.db();
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int n from posts`;
    expect(n).toBe(2);
    const [{ s }] = await sql<{ s: number }[]>`select count(*)::int s from post_metric_snapshots where post_id = '1900000000000000001'`;
    expect(s).toBe(2);
    const [{ t }] = await sql<{ t: number }[]>`select count(*)::int t from transcripts where status = 'pending'`;
    expect(t).toBe(2);
  });

  it("lists, filters and sorts the library", async () => {
    const { items, total } = await mod.posts.listCreatives({ sort: "likes" });
    expect(total).toBe(2);
    expect(items[0].likes).toBe(4200);
    expect(items[0].video?.playbackUrl).toContain("high.mp4");
    expect(items[0].views).toBe(512000);
    expect(items[0].creator?.handle).toBe("dtcfounder");
    expect((await mod.posts.listCreatives({ q: "moisturizer" })).total).toBe(1);
    expect((await mod.posts.listCreatives({ minLikes: 1000 })).total).toBe(1);
    expect((await mod.posts.listCreatives({ creator: "@DTCfounder" })).total).toBe(1);
  });

  it("saves to swipe file and collections", async () => {
    const cols = await mod.library.listCollections();
    expect(cols.length).toBeGreaterThanOrEqual(8);
    await mod.library.savePost("1900000000000000001", { notes: "great hook", tags: ["hooks"] });
    await mod.library.setPostCollections("1900000000000000001", [cols[0].id]);
    const detail = await mod.posts.getCreative("1900000000000000001");
    expect(detail?.saved).toBe(true);
    expect(detail?.savedInfo?.notes).toBe("great hook");
    expect(detail?.savedInfo?.collectionIds).toEqual([cols[0].id]);
    expect((await mod.posts.listCreatives({ collectionId: cols[0].id })).total).toBe(1);
    expect((await mod.posts.listCreatives({ savedOnly: true })).total).toBe(1);
  });

  it("computes creator stats and records network mentions", async () => {
    await mod.ingest.recomputeCreatorStats();
    const c = await mod.creators.getCreatorByHandle("dtcfounder");
    expect(c?.postCount).toBe(1);
    expect(c?.avgLikes).toBe(4200);
    const all = normalizeTweetResponse(xApiSearchResponse as never);
    await mod.ingest.recordNetworkMentions(all, 0);
    const suggested = await mod.creators.listCreators({ view: "suggested" });
    expect(suggested.find((s) => s.handle === "creativeguy")?.networkMentions).toBe(2);
  });

  it("excluded creators are skipped on future discovery", async () => {
    const c = await mod.creators.getCreatorByHandle("dtcfounder");
    await mod.creators.updateCreatorFlags(c!.id, { isExcluded: true });
    const all = normalizeTweetResponse(xApiSearchResponse as never);
    const r = await mod.ingest.ingestPost(all[0], { source: "x_api_search", minLikes: 0 });
    expect(r.status).toBe("skipped");
    expect((await mod.posts.listCreatives({})).total).toBe(1);
  });
});
