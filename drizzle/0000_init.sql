CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text,
  artist text,
  spotify_track_url text,
  release_date text,
  release_status text,
  comparable_artists jsonb NOT NULL DEFAULT '[]'::jsonb,
  target_regions jsonb NOT NULL DEFAULT '[]'::jsonb,
  genre_exclusions jsonb NOT NULL DEFAULT '[]'::jsonb,
  free_only boolean NOT NULL DEFAULT true,
  allow_paid_review boolean NOT NULL DEFAULT false,
  audio_storage_key text,
  audio_hash text,
  audio_mime text,
  audio_bytes integer,
  duration_sec double precision,
  audio_expires_at timestamptz,
  status text NOT NULL DEFAULT 'uploaded',
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS song_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_hash text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  profile_json jsonb NOT NULL,
  user_corrections jsonb,
  openai_file_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS song_profiles_cache_idx
  ON song_profiles (user_id, track_hash, model, prompt_version);

CREATE TABLE IF NOT EXISTS research_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  type text NOT NULL,
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  depth text NOT NULL DEFAULT 'standard',
  status text NOT NULL DEFAULT 'queued',
  budget_usd numeric(10,4) NOT NULL,
  reserved_usd numeric(10,4) NOT NULL DEFAULT 0,
  spent_usd numeric(10,4) NOT NULL DEFAULT 0,
  caps jsonb NOT NULL,
  coverage jsonb,
  error text,
  lease_owner text,
  lease_expires_at timestamptz,
  cancel_requested boolean NOT NULL DEFAULT false,
  idempotency_key text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS research_jobs_queue_idx ON research_jobs (status, lease_expires_at, created_at);

CREATE TABLE IF NOT EXISTS job_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES research_jobs(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'info',
  message text NOT NULL,
  data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS curators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text,
  website text,
  instagram text,
  tiktok text,
  identity_status text NOT NULL DEFAULT 'unknown',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  playlist_name text NOT NULL,
  playlist_url text,
  playlist_id text,
  curator_id uuid REFERENCES curators(id) ON DELETE SET NULL,
  stated_genres jsonb NOT NULL DEFAULT '[]'::jsonb,
  stated_moods jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS playlists_user_platform_id_idx
  ON playlists (user_id, platform, playlist_id)
  WHERE playlist_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS submission_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  playlist_id uuid REFERENCES playlists(id) ON DELETE CASCADE,
  curator_id uuid REFERENCES curators(id) ON DELETE SET NULL,
  url text,
  email text,
  tier text NOT NULL,
  status text NOT NULL,
  cost_type text NOT NULL DEFAULT 'unknown',
  amount numeric(10,2),
  currency text,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id uuid REFERENCES research_jobs(id) ON DELETE SET NULL,
  song_id uuid REFERENCES songs(id) ON DELETE CASCADE,
  source_url text NOT NULL,
  source_type text NOT NULL,
  access_scope text NOT NULL,
  usage_scope text NOT NULL,
  provider text,
  query text,
  title text,
  snippet text,
  excerpt text,
  restricted_pointer boolean NOT NULL DEFAULT false,
  retrieved_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

CREATE TABLE IF NOT EXISTS playlist_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  job_id uuid REFERENCES research_jobs(id) ON DELETE SET NULL,
  playlist_id uuid REFERENCES playlists(id) ON DELETE SET NULL,
  curator_id uuid REFERENCES curators(id) ON DELETE SET NULL,
  platform text NOT NULL,
  playlist_name text NOT NULL,
  playlist_url text,
  external_playlist_id text,
  curator_name text,
  curator_website text,
  curator_instagram text,
  curator_tiktok text,
  public_submission_email text,
  submission_url text,
  best_action_url text,
  submission_tier text NOT NULL,
  submission_status text NOT NULL,
  identity_status text NOT NULL,
  cost_type text NOT NULL DEFAULT 'unknown',
  cost_amount numeric(10,2),
  cost_currency text,
  stated_genres jsonb NOT NULL DEFAULT '[]'::jsonb,
  stated_moods jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligibility_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  follower_count integer,
  follower_count_as_of timestamptz,
  fit_score integer NOT NULL,
  actionability_score integer NOT NULL,
  confidence_score integer NOT NULL,
  freshness_score integer NOT NULL,
  total_score integer NOT NULL,
  match_reason text NOT NULL,
  flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  score_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  workflow_status text NOT NULL DEFAULT 'new',
  actionable boolean NOT NULL DEFAULT false,
  research_queue boolean NOT NULL DEFAULT false,
  checked_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS match_evidence (
  match_id uuid NOT NULL REFERENCES playlist_matches(id) ON DELETE CASCADE,
  evidence_id uuid NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
  claim_type text NOT NULL,
  PRIMARY KEY (match_id, evidence_id, claim_type)
);

CREATE TABLE IF NOT EXISTS trend_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  job_id uuid REFERENCES research_jobs(id) ON DELETE SET NULL,
  trend_name text NOT NULL,
  platform text NOT NULL,
  source_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  observed_at timestamptz,
  published_at timestamptz,
  label text NOT NULL,
  why_fits text NOT NULL,
  confidence text NOT NULL,
  video_concept text NOT NULL,
  opening_hook text NOT NULL,
  section_start_sec double precision,
  section_end_sec double precision,
  caption_idea text NOT NULL,
  rights_note text NOT NULL,
  fit_score integer NOT NULL,
  evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audience_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  job_id uuid REFERENCES research_jobs(id) ON DELETE SET NULL,
  listener_type text NOT NULL,
  music_styles jsonb NOT NULL DEFAULT '[]'::jsonb,
  aesthetics jsonb NOT NULL DEFAULT '[]'::jsonb,
  comparable_artists jsonb NOT NULL DEFAULT '[]'::jsonb,
  interests jsonb NOT NULL DEFAULT '[]'::jsonb,
  communities jsonb NOT NULL DEFAULT '[]'::jsonb,
  platforms jsonb NOT NULL DEFAULT '[]'::jsonb,
  regions jsonb NOT NULL DEFAULT '[]'::jsonb,
  strategy text NOT NULL,
  evidence_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  hypotheses jsonb NOT NULL DEFAULT '[]'::jsonb,
  observed_facts jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence text NOT NULL,
  test_idea text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_budget_usd numeric(10,4) NOT NULL DEFAULT 3,
  default_depth text NOT NULL DEFAULT 'standard',
  free_only boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id uuid REFERENCES research_jobs(id) ON DELETE SET NULL,
  provider text NOT NULL,
  operation text NOT NULL,
  request_id text,
  idempotency_key text NOT NULL,
  reserved_usd numeric(10,6) NOT NULL,
  actual_usd numeric(10,6),
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS provider_usage_idempotency_idx
  ON provider_usage (idempotency_key);

CREATE TABLE IF NOT EXISTS url_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_url text NOT NULL,
  status_code integer,
  final_url text,
  content_type text,
  text_excerpt text,
  blocked_reason text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS url_cache_canonical_idx ON url_cache (canonical_url);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
