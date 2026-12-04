/**
 * Database schema, applied automatically on first use (see ./schema.ts).
 * Append new migrations to the end of this list; never edit an applied one.
 */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "0001_init.sql",
    sql: `
-- Swipe Machine — initial schema
-- Works on Supabase (Postgres 15+) and plain Postgres.
-- All access happens server-side through DATABASE_URL; RLS is enabled with no
-- policies so the public anon key can never read or write these tables.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Creators
-- ---------------------------------------------------------------------------
create table if not exists creators (
  id                  uuid primary key default gen_random_uuid(),
  x_user_id           text unique,
  handle              text not null,
  name                text,
  profile_image_url   text,
  bio                 text,
  followers_count     integer,
  following_count     integer,
  verified            boolean,
  -- 'discovered' (author of a matching post), 'network' (mentioned/quoted by a
  -- relevant creator), 'manual' (added by you)
  source              text not null default 'discovered',
  is_followed         boolean not null default false,
  is_prioritized      boolean not null default false,
  is_excluded         boolean not null default false,
  relevance_score     integer not null default 0,
  avg_likes           numeric,
  avg_engagement_rate numeric,
  post_count          integer not null default 0,
  network_mentions    integer not null default 0,
  last_discovered_at  timestamptz,
  last_pulled_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index if not exists creators_handle_lower_idx on creators (lower(handle));

-- ---------------------------------------------------------------------------
-- Posts (one row per X status id — the id itself is the dedupe key)
-- ---------------------------------------------------------------------------
create table if not exists posts (
  id                text primary key,
  creator_id        uuid references creators(id) on delete set null,
  url               text not null,
  text              text not null default '',
  lang              text,
  published_at      timestamptz,
  discovered_at     timestamptz not null default now(),
  last_refreshed_at timestamptz,
  like_count        integer not null default 0,
  repost_count      integer not null default 0,
  reply_count       integer not null default 0,
  quote_count       integer not null default 0,
  bookmark_count    integer,
  view_count        bigint,
  has_video         boolean not null default false,
  quoted_post_id    text,
  -- ugc_ad | founder_ad | vsl | advertorial | creative_breakdown | product_demo |
  -- problem_solution | testimonial | other   (set by AI triage when available)
  content_type      text,
  heuristic_score   integer not null default 0,
  ai_relevance      integer,
  relevance_score   integer not null default 0,
  engagement_rate   numeric,
  rank_score        numeric not null default 0,
  triage_status     text not null default 'pending', -- pending | done | skipped | failed
  triage_reason     text,
  is_hidden         boolean not null default false,
  discovery_source  text,      -- x_api_search | x_api_creator | grok_x_search | manual
  discovery_query   text,
  metrics_source    text,      -- x_api | x_embed
  raw               jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists posts_creator_idx on posts (creator_id);
create index if not exists posts_likes_idx on posts (like_count desc);
create index if not exists posts_discovered_idx on posts (discovered_at desc);
create index if not exists posts_published_idx on posts (published_at desc);
create index if not exists posts_relevance_idx on posts (relevance_score desc);
create index if not exists posts_rank_idx on posts (rank_score desc);
create index if not exists posts_text_search_idx on posts using gin (to_tsvector('english', text));

-- Engagement history (one row per observation)
create table if not exists post_metric_snapshots (
  id            bigserial primary key,
  post_id       text not null references posts(id) on delete cascade,
  captured_at   timestamptz not null default now(),
  like_count    integer not null,
  repost_count  integer not null,
  reply_count   integer not null,
  quote_count   integer not null,
  view_count    bigint,
  source        text
);
create index if not exists post_metric_snapshots_post_idx on post_metric_snapshots (post_id, captured_at);

-- ---------------------------------------------------------------------------
-- Videos
-- ---------------------------------------------------------------------------
create table if not exists videos (
  id              uuid primary key default gen_random_uuid(),
  post_id         text not null references posts(id) on delete cascade,
  media_key       text not null unique,
  position        integer not null default 0,
  media_type      text not null default 'video', -- video | animated_gif
  thumbnail_url   text,
  duration_ms     integer,
  width           integer,
  height          integer,
  view_count      bigint,
  variants        jsonb not null default '[]'::jsonb,
  playback_url    text,   -- best progressive mp4 for the in-app player
  audio_url       text,   -- smallest mp4 for transcription
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists videos_post_idx on videos (post_id);

-- ---------------------------------------------------------------------------
-- Transcripts (original spoken words — never AI-rewritten)
-- ---------------------------------------------------------------------------
create table if not exists transcripts (
  id            uuid primary key default gen_random_uuid(),
  video_id      uuid not null unique references videos(id) on delete cascade,
  post_id       text not null references posts(id) on delete cascade,
  -- pending | processing | completed | failed | unavailable | no_speech
  status        text not null default 'pending',
  provider      text,
  model         text,
  language      text,
  text          text,
  segments      jsonb,       -- [{start, end, speaker, text}]
  speaker_count integer,
  error         text,
  attempts      integer not null default 0,
  started_at    timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists transcripts_status_idx on transcripts (status);
create index if not exists transcripts_post_idx on transcripts (post_id);

-- ---------------------------------------------------------------------------
-- AI analyses (clearly separate from transcripts)
-- ---------------------------------------------------------------------------
create table if not exists analyses (
  id             uuid primary key default gen_random_uuid(),
  post_id        text not null references posts(id) on delete cascade,
  transcript_id  uuid references transcripts(id) on delete set null,
  kind           text not null default 'creative_breakdown',
  status         text not null default 'completed', -- completed | failed
  provider       text not null,
  model          text not null,
  result         jsonb,
  error          text,
  created_at     timestamptz not null default now()
);
create index if not exists analyses_post_idx on analyses (post_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Brand adaptations (Phase 4 — prompt supplied later via Settings)
-- ---------------------------------------------------------------------------
create table if not exists adaptations (
  id              uuid primary key default gen_random_uuid(),
  post_id         text not null references posts(id) on delete cascade,
  transcript_id   uuid references transcripts(id) on delete set null,
  status          text not null default 'completed', -- completed | failed
  provider        text not null,
  model           text not null,
  prompt_hash     text,
  source_text     text not null,
  adapted_text    text,
  edited_text     text,
  title           text,
  error           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists adaptations_post_idx on adaptations (post_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Swipe file
-- ---------------------------------------------------------------------------
create table if not exists saved_items (
  post_id    text primary key references posts(id) on delete cascade,
  notes      text,
  tags       text[] not null default '{}',
  saved_at   timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists collections (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists collection_items (
  collection_id uuid not null references collections(id) on delete cascade,
  post_id       text not null references posts(id) on delete cascade,
  added_at      timestamptz not null default now(),
  primary key (collection_id, post_id)
);

-- ---------------------------------------------------------------------------
-- Discovery configuration + job log
-- ---------------------------------------------------------------------------
create table if not exists discovery_queries (
  id            uuid primary key default gen_random_uuid(),
  label         text not null,
  query         text not null,
  enabled       boolean not null default true,
  last_run_at   timestamptz,
  last_found    integer,
  created_at    timestamptz not null default now()
);

create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists job_runs (
  id           uuid primary key default gen_random_uuid(),
  job          text not null,           -- daily | discover | refresh | process | ...
  trigger      text not null,           -- cron | manual | cli
  status       text not null default 'running', -- running | succeeded | partial | failed
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  stats        jsonb not null default '{}'::jsonb,
  log          jsonb not null default '[]'::jsonb,
  error        text
);
create index if not exists job_runs_started_idx on job_runs (started_at desc);

-- ---------------------------------------------------------------------------
-- Lock down: RLS on, no policies (server uses a privileged connection)
-- ---------------------------------------------------------------------------
alter table creators              enable row level security;
alter table posts                 enable row level security;
alter table post_metric_snapshots enable row level security;
alter table videos                enable row level security;
alter table transcripts           enable row level security;
alter table analyses              enable row level security;
alter table adaptations           enable row level security;
alter table saved_items           enable row level security;
alter table collections           enable row level security;
alter table collection_items      enable row level security;
alter table discovery_queries     enable row level security;
alter table settings              enable row level security;
alter table job_runs              enable row level security;

-- ---------------------------------------------------------------------------
-- Seed configuration (not content): suggested collections + starter queries
-- ---------------------------------------------------------------------------
insert into collections (name, description, sort_order) values
  ('Winning Hooks', 'Openers that stop the scroll', 1),
  ('UGC Ads', 'Creator-style testimonial and demo ads', 2),
  ('Storytelling Ads', 'Narrative-driven creatives', 3),
  ('VSLs', 'Video sales letters and long-form', 4),
  ('Founder Ads', 'Founder-led, talking-head creatives', 5),
  ('Problem-Solution Ads', 'Pain → agitation → product', 6),
  ('Competitor Creatives', 'What competitors are running', 7),
  ('Adapted Scripts', 'Scripts adapted for my brand', 8)
on conflict (name) do nothing;

insert into discovery_queries (label, query) values
  ('UGC ads', '("ugc ad" OR "ugc ads" OR "ugc creative" OR "ugc video")'),
  ('Winning creatives', '("winning ad" OR "winning creative" OR "best performing ad" OR "top performing ad" OR "this ad did")'),
  ('Meta / Facebook ads', '("facebook ad" OR "meta ad" OR "meta ads" OR "fb ad") (creative OR hook OR script OR scaled OR spend)'),
  ('Hooks & scripts', '("ad script" OR "hook rate" OR "hooks that" OR "this hook" OR "video hook")'),
  ('DTC brand growth', '(dtc OR "d2c" OR ecom OR "e-commerce" OR shopify) (ad OR creative OR video) (scaled OR revenue OR roas)'),
  ('VSLs & advertorials', '(vsl OR advertorial OR "video sales letter")'),
  ('Creative breakdowns', '("creative breakdown" OR "ad breakdown" OR "creative strategy" OR "creative strategist")'),
  ('Viral product marketing', '("viral product" OR "tiktok shop" OR "went viral") (ad OR brand OR product) (sales OR revenue OR sold)')
on conflict do nothing;
`,
  },
];
