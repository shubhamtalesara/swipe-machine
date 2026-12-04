import "server-only";
import { db } from "@/lib/db/client";
import { getSettings, type DiscoverySettings } from "@/lib/db/settings";
import type { JobLogger } from "@/lib/db/jobs";
import { env } from "@/lib/env";
import { buildFromQueries, lookupUsers, searchRecent, xApiAvailable } from "@/lib/x/api";
import { hydratePosts, hydrationAvailable } from "@/lib/x/hydrate";
import type { NormalizedPost } from "@/lib/x/types";
import { parseHandle, parseStatusId } from "@/lib/x/types";
import { grokCreatorSearch, grokTopicSearch } from "./grok-search";
import { ingestPost, recomputeCreatorStats, recordNetworkMentions, upsertCreator, type IngestContext } from "./ingest";

/** Ingest a batch, including videos that live in quoted posts. */
async function ingestBatch(
  posts: NormalizedPost[],
  baseCtx: IngestContext,
  log: JobLogger,
  ctxFor?: (p: NormalizedPost) => Partial<IngestContext>,
) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  let inserted = 0;
  let updated = 0;
  for (const p of posts) {
    const ctx = { ...baseCtx, ...ctxFor?.(p) };
    try {
      let r = await ingestPost(p, ctx);
      // A high-engagement post quoting a video ad: keep the quoted video too,
      // even if the original ad has fewer likes than the threshold.
      if (r.status === "skipped" && r.reason === "no video" && p.quotedPostId && p.metrics.likes >= ctx.minLikes) {
        const quoted = byId.get(p.quotedPostId);
        if (quoted && quoted.videos.length) {
          r = await ingestPost(quoted, { ...ctx, force: true, query: `quoted by @${p.author.handle} (${p.metrics.likes} likes)` });
        }
      }
      if (r.status === "inserted") inserted++;
      else if (r.status === "updated") updated++;
    } catch (err) {
      log.error(`ingest ${p.id} failed`, err);
    }
  }
  log.add("posts_inserted", inserted);
  log.add("posts_updated", updated);
  return { inserted, updated };
}

async function enabledQueries() {
  return db()<{ id: string; label: string; query: string }[]>`
    select id, label, query from discovery_queries where enabled order by created_at`;
}

async function markQuery(id: string, found: number) {
  await db()`update discovery_queries set last_run_at = now(), last_found = ${found} where id = ${id}`;
}

// ---------------------------------------------------------------------------
async function discoverViaXApi(s: DiscoverySettings, log: JobLogger, collected: NormalizedPost[]) {
  for (const q of await enabledQueries()) {
    try {
      const posts = await searchRecent(q.query);
      collected.push(...posts);
      const qualifying = posts.filter((p) => p.metrics.likes >= s.minLikes);
      const r = await ingestBatch(posts, { source: "x_api_search", query: q.label, minLikes: s.minLikes }, log);
      await markQuery(q.id, qualifying.length);
      log.info(`X search "${q.label}": ${posts.length} video posts, ${qualifying.length} ≥ ${s.minLikes} likes, ${r.inserted} new`);
    } catch (err) {
      log.error(`X search "${q.label}" failed`, err);
    }
  }
}

async function discoverViaGrok(s: DiscoverySettings, log: JobLogger, collected: NormalizedPost[]) {
  for (const q of await enabledQueries()) {
    try {
      const { ids } = await grokTopicSearch(q.label, q.query, s.minLikes);
      if (!ids.length) {
        log.info(`Grok search "${q.label}": no posts cited`);
        await markQuery(q.id, 0);
        continue;
      }
      const posts = await hydratePosts(ids);
      collected.push(...posts);
      const r = await ingestBatch(posts, { source: "grok_x_search", query: q.label, minLikes: s.minLikes }, log);
      await markQuery(q.id, posts.filter((p) => p.metrics.likes >= s.minLikes).length);
      log.info(`Grok search "${q.label}": ${ids.length} cited, ${posts.length} hydrated, ${r.inserted} new`);
    } catch (err) {
      log.error(`Grok search "${q.label}" failed`, err);
    }
  }
}

async function creatorsToPull(s: DiscoverySettings) {
  return db()<{ id: string; handle: string; x_user_id: string | null; boosted: boolean }[]>`
    select id, handle, x_user_id, (is_followed or is_prioritized) as boosted
    from creators
    where not is_excluded
      and (is_followed or is_prioritized
           or (source = 'network' and network_mentions >= ${s.networkMentionThreshold})
           or (source <> 'network' and relevance_score >= ${s.minRelevance}))
    order by is_prioritized desc, is_followed desc, relevance_score desc, network_mentions desc,
             last_pulled_at asc nulls first
    limit ${s.maxCreatorsPerRun}`;
}

async function pullCreators(s: DiscoverySettings, log: JobLogger, collected: NormalizedPost[]) {
  const creators = await creatorsToPull(s);
  if (!creators.length) return;
  const boosted = new Set(creators.filter((c) => c.boosted).map((c) => c.handle.toLowerCase()));
  // Followed / prioritized creators use a lower bar: their output is pre-vetted.
  const boostedMin = Math.max(25, Math.round(s.minLikes / 4));

  // Fill in profile data for network candidates we only know by handle.
  if (xApiAvailable()) {
    const unresolved = creators.filter((c) => !c.x_user_id).map((c) => c.handle);
    if (unresolved.length) {
      try {
        for (const u of await lookupUsers(unresolved)) await upsertCreator(u, "network");
      } catch (err) {
        log.warn(`Profile lookup failed: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  const handles = creators.map((c) => c.handle);
  const ingestFor = async (posts: NormalizedPost[], source: IngestContext["source"]) => {
    collected.push(...posts);
    await ingestBatch(posts, { source, minLikes: s.minLikes }, log, (p) => ({
      query: `creator @${p.author.handle}`,
      minLikes: boosted.has(p.author.handle.toLowerCase()) ? boostedMin : s.minLikes,
    }));
  };

  if (xApiAvailable() && s.useXApiSearch) {
    for (const q of buildFromQueries(handles)) {
      try {
        await ingestFor(await searchRecent(q, { sortOrder: "recency", maxPages: 1 }), "x_api_creator");
      } catch (err) {
        log.error("Creator pull (X API) failed", err);
      }
    }
  } else if (env.xaiApiKey() && s.useGrokSearch && hydrationAvailable()) {
    for (let i = 0; i < handles.length; i += 10) {
      const group = handles.slice(i, i + 10);
      try {
        const { ids } = await grokCreatorSearch(group, boostedMin);
        if (ids.length) await ingestFor(await hydratePosts(ids), "grok_x_search");
      } catch (err) {
        log.error(`Creator pull (Grok) failed for ${group.join(", ")}`, err);
      }
    }
  }
  await db()`update creators set last_pulled_at = now() where id in ${db()(creators.map((c) => c.id))}`;
  log.add("creators_pulled", creators.length);
  log.info(`Pulled recent posts for ${creators.length} creators`);
}

/** Full discovery pass: keyword search (X API and/or Grok), creator pulls, network expansion. */
export async function runDiscovery(log: JobLogger) {
  const s = await getSettings("discovery");
  const collected: NormalizedPost[] = [];
  const canX = xApiAvailable() && s.useXApiSearch;
  const canGrok = Boolean(env.xaiApiKey()) && s.useGrokSearch && hydrationAvailable();

  if (!canX && !canGrok) {
    throw new Error(
      "No discovery source available. Configure X_BEARER_TOKEN (X API search) and/or XAI_API_KEY (Grok X search) and enable it in Settings.",
    );
  }
  if (canX) await discoverViaXApi(s, log, collected);
  if (canGrok) await discoverViaGrok(s, log, collected);
  if (s.pullCreatorTimelines) await pullCreators(s, log, collected);

  const mentioned = await recordNetworkMentions(collected, s.minRelevance);
  if (mentioned) log.info(`Recorded ${mentioned} mentioned/quoted accounts for creator network discovery`);
  await recomputeCreatorStats();
  log.add("posts_seen", collected.length);
}

/** Re-fetch engagement for recent posts so metric history stays current. */
export async function refreshMetrics(log: JobLogger, limit = 300) {
  if (!hydrationAvailable()) {
    log.warn("Metric refresh skipped: no X data source configured");
    return;
  }
  const s = await getSettings("discovery");
  const rows = await db()<{ id: string }[]>`
    select id from posts
    where discovered_at > now() - make_interval(days => ${s.refreshWindowDays})
      and (last_refreshed_at is null or last_refreshed_at < now() - interval '12 hours')
    order by last_refreshed_at asc nulls first
    limit ${limit}`;
  if (!rows.length) return;
  try {
    const posts = await hydratePosts(rows.map((r) => r.id));
    const wanted = new Set(rows.map((r) => r.id));
    for (const p of posts.filter((x) => wanted.has(x.id))) {
      try {
        await ingestPost(p, { source: "refresh", force: true, minLikes: 0 });
        log.add("metrics_refreshed");
      } catch (err) {
        log.error(`refresh ${p.id} failed`, err);
      }
    }
    log.info(`Refreshed metrics for ${log.stats.metrics_refreshed ?? 0} posts`);
  } catch (err) {
    log.error("Metric refresh failed", err);
  }
}

/** Manually add a post by URL or id. */
export async function addPostByUrl(input: string): Promise<{ id: string; status: string }> {
  const id = parseStatusId(input);
  if (!id) throw new Error("That doesn't look like an X post URL");
  if (!hydrationAvailable()) throw new Error("No X data source configured (set X_BEARER_TOKEN or enable X_EMBED_FALLBACK)");
  const posts = await hydratePosts([id]);
  const main = posts.find((p) => p.id === id);
  if (!main) throw new Error("Post not found or not accessible (deleted, protected, or age-restricted)");
  let target = main;
  // If the post itself has no video but quotes one, store the quoted video post too.
  if (!main.videos.length && main.quotedPostId) {
    const quoted = posts.find((p) => p.id === main.quotedPostId);
    if (quoted?.videos.length) target = quoted;
  }
  const r = await ingestPost(target, { source: "manual", force: true, minLikes: 0, query: "added manually" });
  if (target !== main) await ingestPost(main, { source: "manual", force: true, minLikes: 0, query: "added manually" });
  await recomputeCreatorStats();
  return { id: target.id, status: r.status };
}

/** Manually add a creator by handle or profile URL. */
export async function addCreatorByHandle(input: string): Promise<string> {
  const handle = parseHandle(input);
  if (!handle) throw new Error("Enter a valid X handle or profile URL");
  if (xApiAvailable()) {
    const [u] = await lookupUsers([handle]);
    if (!u) throw new Error(`@${handle} not found`);
    const id = await upsertCreator(u, "manual");
    await db()`update creators set is_followed = true, is_excluded = false where id = ${id}`;
    return id;
  }
  const [row] = await db()<{ id: string }[]>`
    insert into creators (handle, source, is_followed) values (${handle}, 'manual', true)
    on conflict ((lower(handle))) do update set is_followed = true, is_excluded = false, updated_at = now()
    returning id`;
  return row.id;
}
