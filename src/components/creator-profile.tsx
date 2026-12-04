"use client";

import { ArrowLeft, SquareArrowOutUpRight } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { useApi } from "@/lib/client/use-api";
import type { CreatorDTO } from "@/lib/db/types";
import { compact, timeAgo } from "@/lib/utils";
import { LibraryView } from "./library-view";
import { Avatar, Badge, Spinner } from "./ui";

export function CreatorProfile({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const { data, loading } = useApi<{ creators: CreatorDTO[] }>(`/api/creators?handle=${encodeURIComponent(handle)}`);
  const c = data?.creators[0];

  return (
    <div>
      <div className="border-b border-line px-5 py-5">
        <Link href="/creators" className="mb-4 flex items-center gap-1.5 text-[12.5px] text-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" />
          Creators
        </Link>
        {loading && !data ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <Avatar src={c?.profileImageUrl} alt={handle} size={56} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-[20px] font-semibold tracking-tight">{c?.name ?? `@${handle}`}</h1>
                {c?.isFollowed && <Badge tone="accent">following</Badge>}
                {c?.isPrioritized && <Badge tone="accent">priority</Badge>}
              </div>
              <a href={`https://x.com/${handle}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12.5px] text-muted hover:text-fg">
                @{handle} <SquareArrowOutUpRight className="h-3 w-3" />
              </a>
              {c?.bio && <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-fg-2">{c.bio}</p>}
            </div>
            {c && (
              <dl className="tabular grid grid-cols-4 gap-6 font-mono">
                {[
                  ["Followers", compact(c.followers)],
                  ["Creatives", String(c.postCount)],
                  ["Avg likes", compact(c.avgLikes === null ? null : Math.round(c.avgLikes))],
                  ["Last found", timeAgo(c.lastDiscoveredAt)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="label">{k}</dt>
                    <dd className="mt-0.5 text-[16px] text-fg">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>
      <LibraryView fixed={{ creator: handle, rel: "all" }} hideCreatorFilter emptyTitle={`No creatives from @${handle} yet`} emptyBody="Follow this creator to pull their recent video posts on every discovery run." />
    </div>
  );
}
