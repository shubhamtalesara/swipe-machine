# Swipe Machine — DTC Direct-Response Creative Intelligence

A private, daily-updating library of high-performing **direct-response video creatives** from X: it discovers
DTC/media-buyer/creative-strategist posts with video, ranks them by likes and breakout engagement, plays the
videos inline, transcribes the spoken script verbatim, breaks it down with Grok (hook / body / CTA / scenes /
angles / triggers), and is wired for **"Adapt for my brand"** with your own prompt.

No demo content: the dashboard only shows posts that were actually fetched from X. Anything not yet connected
is labelled **Pending integration**.

---

## What it does

| Area | How |
|---|---|
| **Discovery** | Search topics (editable in Settings) run daily through the **X API v2 recent search** (`has:videos -is:retweet -is:reply`, sorted by relevancy) and/or **Grok's X search tool**. Every Grok result is re-fetched from X, so metrics and media come from X itself, not from the model. Posts below your like threshold (500 / 1K / 5K…) are never stored. |
| **Creators** | Authors of matching posts become creators automatically. Followed / prioritized creators (and top-relevance ones) are pulled every run. Accounts that several relevant creators **mention or quote** appear under *Suggested* — the creator graph grows on its own. Exclude creators to drop them from future runs. Add creators manually by handle. |
| **Ranking** | `rank_score` = log-scaled likes (dominant) + reposts + replies/quotes + views + a **breakout bonus** for likes relative to follower count. `relevance` (0–100) = DR keyword lexicon, blended with **Grok triage** (relevance + content type) when `XAI_API_KEY` is set. |
| **Daily pulls** | Vercel Cron → `/api/cron/daily` (discovery + metric refresh + processing) and `/api/cron/process` (drain transcription/analysis queue). Dedupe is by X post id; every observation writes an engagement snapshot (history chart on each creative). Manual **Run discovery** button with live job status; full job log in Settings. |
| **Transcription** | Deepgram (direct URL, **speaker diarization**, timestamps, filler words kept) or OpenAI/Groq Whisper (upload, timestamps). Statuses: queued / transcribing / transcribed / failed / unavailable / no speech — never silent. Each video is transcribed once; re-run is manual. |
| **Creative breakdown** | Grok returns structured JSON: summary, hook (verbatim + type + why), body, CTA, timestamped scenes, persuasion angles, emotional triggers, story framework, audience, offer, techniques. Shown in a blue **AI-generated** frame, separate from the verbatim transcript. |
| **Brand adaptation** | Settings → *Brand adaptation* holds **your** prompt (empty until you add it). "Adapt for my brand" sends transcript + prompt to Grok and opens original vs. adapted side by side; edit, save, copy, export `.md`; versions kept. |
| **Swipe file** | Save, notes, tags, collections (Winning Hooks, UGC Ads, Storytelling Ads, VSLs, Founder Ads, Problem-Solution Ads, Competitor Creatives, Adapted Scripts + your own), adapted-scripts list, search. |

## Architecture

```
src/
  app/(app)/…            Library, creative detail, swipe file, creators, settings (client UI)
  app/api/…              Route handlers (JSON) — all secrets stay server-side
  app/api/cron/…         Vercel Cron entry points (CRON_SECRET)
  proxy.ts               Password gate (APP_PASSWORD, signed cookie)
  lib/x/                 X data layer: official API v2 client, embed fallback, normalization
  lib/discovery/         Engine (search, Grok search, creator pulls, network), ingest, scoring
  lib/transcription/     Provider interface + Deepgram / OpenAI / Groq, status management
  lib/ai/                Model-agnostic LLM interface; xAI Grok implementation (retries, rate limit)
  lib/analysis/          Triage + creative-breakdown prompts and service
  lib/adaptation/        Prompt templating + adaptation service (your prompt, configurable)
  lib/jobs/runner.ts     Job orchestration with overlap guard, time budget and persisted logs
  lib/db/                Postgres access (postgres.js), typed repositories, schema migrations
                         (applied automatically on first request; RLS on, no public policies)
scripts/                 db:migrate, CLI job runner
```

Adding another model vendor: implement `LLMProvider` (`src/lib/ai/provider.ts`), register it in
`src/lib/ai/index.ts`, and select it per task with `AI_PROVIDER_ANALYSIS` / `AI_PROVIDER_ADAPTATION` /
`AI_PROVIDER_TRIAGE`.

## Setup (about 5 minutes)

1. **Database** — create a free [Supabase](https://supabase.com) project. Click **Connect** → copy the
   **Transaction pooler** link and replace `[YOUR-PASSWORD]` with your database password. That's `DATABASE_URL`.
   You don't need to run any SQL or create users: the app creates its own tables on first use.
2. **Deploy** — import this repo into [Vercel](https://vercel.com/new) and add 3 environment variables:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the link from step 1 |
   | `APP_PASSWORD` | any password — you'll type it to open the dashboard |
   | `CRON_SECRET` | any long random text (lets the daily auto-refresh run) |

3. **Open the site**, sign in with your password, go to **Settings → API keys** and paste your
   **xAI** key (console.x.ai) and **Deepgram** key (console.deepgram.com). Then click **Run discovery**.

`vercel.json` schedules the two daily jobs. Job routes use `maxDuration = 300`; each run has a time budget and
continues where it left off next time.

Keys pasted in Settings are stored in your database and only read on the server; they are never sent back to
the browser. You can also set any of them as environment variables instead (`XAI_API_KEY`, `DEEPGRAM_API_KEY`,
`X_BEARER_TOKEN`, `OPENAI_API_KEY`, `GROQ_API_KEY`) — an environment variable wins over a saved key. All other
optional settings are listed in `.env.example`.

**Running locally:** `cp .env.example .env.local`, fill in `DATABASE_URL` (any Postgres works), `npm install`,
`npm run dev`. Without `APP_PASSWORD` the dashboard is open in development. Long backfills can run without time
limits from any machine: `npm run job -- daily` (or `discover`, `refresh`, `process`, `add <post url>`).

### Data access & compliance

- **X API v2** (official, `X_BEARER_TOKEN`, optional and paid) is the most complete source: recent search covers the last 7 days, so the
  library builds up day by day. API usage is billed by X — `X_SEARCH_MAX_PAGES` and the topic list control
  volume. `min_faves` is not an API operator, so the like threshold is applied after fetching.
- **Grok X search** (official xAI API, `XAI_API_KEY`) is an alternative/extra discovery source; results are
  re-fetched from X before storing.
- **Embed fallback** — without an X token, single posts (Add post, Grok results, metric refresh) are fetched
  from the public endpoint that powers X's embedded-post widget. It returns likes, replies and video, but not
  reposts, views or follower counts; the UI marks those as unavailable. Turn it off with `X_EMBED_FALLBACK=false`.
- Videos play from X's own CDN (`video.twimg.com`); nothing is re-hosted.

## Development

```bash
npm run dev          # Next.js dev server
npm run typecheck
npm run lint
npm test             # unit tests; set TEST_DATABASE_URL to also run the Postgres integration suite
```

The integration suite truncates tables — point `TEST_DATABASE_URL` at a throwaway database only.
