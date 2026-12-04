import { handler } from "@/lib/api";
import { libraryStats } from "@/lib/db/posts";
import { creatorOptions } from "@/lib/db/creators";
import { getSettings } from "@/lib/db/settings";
import { integrationStatus } from "@/lib/env";

/** Header + filter metadata for the dashboard. */
export const GET = handler(async () => {
  const [stats, creators, discovery] = await Promise.all([libraryStats(), creatorOptions(), getSettings("discovery")]);
  return { stats, creators, defaults: { minRelevance: discovery.minRelevance, minLikes: discovery.minLikes }, integrations: integrationStatus() };
});
