"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useApi } from "@/lib/client/use-api";
import type { LibraryStats } from "@/lib/db/posts";
import type { IntegrationStatus } from "@/lib/env";
import type { ClientApiError } from "@/lib/client/api";

export interface Meta {
  stats: LibraryStats;
  creators: { handle: string; n: number }[];
  defaults: { minRelevance: number; minLikes: number };
  integrations: IntegrationStatus;
}

interface MetaCtx {
  meta: Meta | null;
  error: ClientApiError | null;
  loading: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<MetaCtx>({ meta: null, error: null, loading: true, reload: async () => {} });

export function MetaProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useApi<Meta>("/api/meta");
  return <Ctx.Provider value={{ meta: data, error, loading, reload }}>{children}</Ctx.Provider>;
}

export const useMeta = () => useContext(Ctx);
