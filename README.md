# Songpromote

Research application for independent artists. Upload an authorized MP3/WAV, get a native audio-language song profile, then run bounded playlist, trend, and audience research with source evidence.

The app organizes opportunities. It does not guarantee placement or streams, and it never auto-submits, DMs, follows, or buys reviews.

## What it does

1. Validates MP3/WAV uploads (20 MB / 10 min default).
2. Listens with OpenAI Responses API native audio (`gpt-6.3-astra`) and stores an editable JSON profile.
3. Runs playlist discovery across submission-first, playlist-first, and curator-first search paths.
4. Verifies independently published pages, stores evidence, and ranks leads with deterministic scores.
5. Optionally researches dated trends and audience segments.

Spotify URLs may be stored as identity anchors when a curator or directory publishes them. The app does not scrape Spotify, does not call the Spotify API, and does not feed Spotify content into a model. Instagram/TikTok pages are not fetched; indexed search snippets become manual-check pointers.

## Local setup

```bash
cp .env.example .env
# fill DATABASE_URL, AUTH_SECRET, OPENAI_API_KEY, SERPAPI_API_KEY
npm install
npm run db:migrate
npm run dev
```

`WORKER_INLINE=true` starts the job worker inside the Next.js process for local use. For production, run the web service and a separate worker.

```bash
npm run worker
```

Open [http://localhost:3000](http://localhost:3000), register, upload a track, analyze, edit the profile, then confirm a research budget.

## Required secrets

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL (Neon in production) |
| `AUTH_SECRET` | Session cookie signing |
| `OPENAI_API_KEY` | Native audio analysis and evidence extraction |
| `SERPAPI_API_KEY` | Google Search via SerpApi |
| `APP_BASE_URL` | Public app URL |

Deployed uploads should also set Cloudflare R2:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`

Optional:

- `APIFY_TOKEN`, `ENABLE_APIFY=true`, `APIFY_ALLOWED_ACTOR_IDS` — only for specifically permitted public actors. Apify is not permission by itself.

Model IDs default to `gpt-6.3-astra` (audio/reasoning) and `gpt-6.1-terra` (extraction).

## Cost ceilings

Defaults: `$3` per job, 25 searches, 80 candidates, 100 page fetches, 12 minutes. Quick research uses 10 queries / 30 candidates. Deep research requires explicit approval.

The worker reserves published rates before each paid call and refuses new calls after the job or daily cap. Already in-flight vendor requests may still bill. SerpApi reservation uses `SERPAPI_USD_PER_SEARCH` (default `$0.025`, the Starter list rate). Unknown-priced providers stay disabled.

Audio retention defaults to 24 hours. `DELETE /api/songs/:id` removes stored audio.

## Railway

Create two services from this repo, both with the same env vars:

- **web:** `npm run db:migrate && npm start`
- **worker:** `npm run worker` with `WORKER_INLINE=false`

Use Neon for `DATABASE_URL`. Run migrations from the web service on boot.

## Source scope

Permitted core sources: SerpApi Google results, public curator websites, public submission forms, and independently published directories. Pages are fetched with SSRF protections, robots checks, timeouts, and size limits. Login walls, blocks, and social platforms are labeled `manual_check_required`.

A small number of evidenced, actionable leads is preferred over a large unverified list. Zero verified matches is a valid result.

## Tests

```bash
npm test
```

Unit tests use clearly labeled fixtures for ranking, verification, SSRF, dedup, and query allocation. They do not stand in for live research.

Opt-in live smoke test (requires real keys and a running app):

```bash
npm run smoke
```

## API

Authenticated routes include song upload/analysis/profile, research jobs, playlist/trend/audience results, CSV export, link recheck, song delete, and provider status. See `src/app/api`.
