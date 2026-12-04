/** Row/DTO shapes shared by server code and client components. No server imports here. */

export type TranscriptStatus = "pending" | "processing" | "completed" | "failed" | "unavailable" | "no_speech";

export const CONTENT_TYPES = [
  "ugc_ad",
  "founder_ad",
  "vsl",
  "advertorial",
  "creative_breakdown",
  "product_demo",
  "problem_solution",
  "testimonial",
  "other",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_TYPE_LABELS: Record<string, string> = {
  ugc_ad: "UGC ad",
  founder_ad: "Founder ad",
  vsl: "VSL",
  advertorial: "Advertorial",
  creative_breakdown: "Creative breakdown",
  product_demo: "Product demo",
  problem_solution: "Problem / solution",
  testimonial: "Testimonial",
  other: "Other",
};

export interface CreatorSummary {
  id: string;
  handle: string;
  name: string | null;
  profileImageUrl: string | null;
  followers: number | null;
  verified: boolean | null;
}

export interface VideoDTO {
  id: string;
  mediaKey: string;
  mediaType: string;
  thumbnailUrl: string | null;
  playbackUrl: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  viewCount: number | null;
}

export interface CreativeCardDTO {
  id: string;
  url: string;
  text: string;
  publishedAt: string | null;
  discoveredAt: string;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  views: number | null;
  relevance: number;
  rankScore: number;
  engagementRate: number | null;
  contentType: string | null;
  triageStatus: string;
  metricsSource: string | null;
  discoverySource: string | null;
  creator: CreatorSummary | null;
  video: VideoDTO | null;
  transcriptStatus: TranscriptStatus | null;
  hasAnalysis: boolean;
  saved: boolean;
}

export interface TranscriptSegment {
  start: number | null;
  end: number | null;
  speaker: string | null;
  text: string;
}

export interface TranscriptDTO {
  id: string;
  videoId: string;
  status: TranscriptStatus;
  provider: string | null;
  model: string | null;
  language: string | null;
  text: string | null;
  segments: TranscriptSegment[] | null;
  speakerCount: number | null;
  error: string | null;
  attempts: number;
  completedAt: string | null;
}

export interface AnalysisResult {
  summary: string;
  content_type: string;
  hook: { text: string; type: string; why_it_works: string };
  body: { text: string; summary: string };
  cta: { text: string; type: string } | null;
  scenes: { label: string; start: number | null; end: number | null; text: string; purpose: string }[];
  persuasion_angles: { angle: string; evidence: string }[];
  emotional_triggers: { trigger: string; evidence: string }[];
  storytelling_structure: { framework: string; beats: string[] };
  target_audience: string;
  offer: string | null;
  notable_techniques: string[];
}

export interface AnalysisDTO {
  id: string;
  status: string;
  provider: string;
  model: string;
  result: AnalysisResult | null;
  error: string | null;
  createdAt: string;
}

export interface AdaptationDTO {
  id: string;
  status: string;
  provider: string;
  model: string;
  sourceText: string;
  adaptedText: string | null;
  editedText: string | null;
  title: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MetricSnapshotDTO {
  capturedAt: string;
  likes: number;
  reposts: number;
  replies: number;
  views: number | null;
}

export interface SavedInfoDTO {
  notes: string | null;
  tags: string[];
  savedAt: string;
  collectionIds: string[];
}

export interface CreativeDetailDTO extends CreativeCardDTO {
  lang: string | null;
  bookmarks: number | null;
  heuristicScore: number;
  aiRelevance: number | null;
  triageReason: string | null;
  discoveryQuery: string | null;
  lastRefreshedAt: string | null;
  quotedPostId: string | null;
  creatorBio: string | null;
  videos: VideoDTO[];
  transcripts: TranscriptDTO[];
  analysis: AnalysisDTO | null;
  adaptations: AdaptationDTO[];
  snapshots: MetricSnapshotDTO[];
  savedInfo: SavedInfoDTO | null;
}

export interface CreatorDTO {
  id: string;
  xUserId: string | null;
  handle: string;
  name: string | null;
  profileImageUrl: string | null;
  bio: string | null;
  followers: number | null;
  verified: boolean | null;
  source: string;
  isFollowed: boolean;
  isPrioritized: boolean;
  isExcluded: boolean;
  relevance: number;
  avgLikes: number | null;
  avgEngagementRate: number | null;
  postCount: number;
  networkMentions: number;
  lastDiscoveredAt: string | null;
  lastPulledAt: string | null;
  createdAt: string;
}

export interface CollectionDTO {
  id: string;
  name: string;
  description: string | null;
  itemCount: number;
}

export interface JobRunDTO {
  id: string;
  job: string;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  stats: Record<string, unknown>;
  log: { at: string; level: string; message: string }[];
  error: string | null;
}

export interface DiscoveryQueryDTO {
  id: string;
  label: string;
  query: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastFound: number | null;
}

export type SortKey = "rank" | "likes" | "views" | "reposts" | "discovered" | "published" | "relevance";

export interface LibraryFilters {
  q?: string;
  sort?: SortKey;
  creator?: string;
  contentType?: string;
  minLikes?: number;
  minRelevance?: number;
  from?: string;
  to?: string;
  savedOnly?: boolean;
  collectionId?: string;
  transcript?: "any" | "completed" | "pending" | "failed";
  includeHidden?: boolean;
  limit?: number;
  offset?: number;
}
