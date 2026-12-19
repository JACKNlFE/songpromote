import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const songs = pgTable("songs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title"),
  artist: text("artist"),
  spotifyTrackUrl: text("spotify_track_url"),
  releaseDate: text("release_date"),
  releaseStatus: text("release_status"),
  comparableArtists: jsonb("comparable_artists").$type<string[]>().notNull().default([]),
  targetRegions: jsonb("target_regions").$type<string[]>().notNull().default([]),
  genreExclusions: jsonb("genre_exclusions").$type<string[]>().notNull().default([]),
  freeOnly: boolean("free_only").notNull().default(true),
  allowPaidReview: boolean("allow_paid_review").notNull().default(false),
  audioStorageKey: text("audio_storage_key"),
  audioHash: text("audio_hash"),
  audioMime: text("audio_mime"),
  audioBytes: integer("audio_bytes"),
  durationSec: doublePrecision("duration_sec"),
  audioExpiresAt: timestamp("audio_expires_at", { withTimezone: true }),
  status: text("status").notNull().default("uploaded"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const songProfiles = pgTable(
  "song_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    songId: uuid("song_id")
      .notNull()
      .references(() => songs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    trackHash: text("track_hash").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    profileJson: jsonb("profile_json").notNull(),
    userCorrections: jsonb("user_corrections"),
    openaiFileId: text("openai_file_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("song_profiles_cache_idx").on(
      t.userId,
      t.trackHash,
      t.model,
      t.promptVersion,
    ),
  ],
);

export const researchJobs = pgTable("research_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  songId: uuid("song_id")
    .notNull()
    .references(() => songs.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  branches: jsonb("branches").$type<string[]>().notNull().default([]),
  depth: text("depth").notNull().default("standard"),
  status: text("status").notNull().default("queued"),
  budgetUsd: numeric("budget_usd", { precision: 10, scale: 4 }).notNull(),
  reservedUsd: numeric("reserved_usd", { precision: 10, scale: 4 }).notNull().default("0"),
  spentUsd: numeric("spent_usd", { precision: 10, scale: 4 }).notNull().default("0"),
  caps: jsonb("caps").notNull(),
  coverage: jsonb("coverage"),
  error: text("error"),
  leaseOwner: text("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
  idempotencyKey: text("idempotency_key"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const jobEvents = pgTable("job_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => researchJobs.id, { onDelete: "cascade" }),
  level: text("level").notNull().default("info"),
  message: text("message").notNull(),
  data: jsonb("data"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const curators = pgTable("curators", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name"),
  website: text("website"),
  instagram: text("instagram"),
  tiktok: text("tiktok"),
  identityStatus: text("identity_status").notNull().default("unknown"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const playlists = pgTable(
  "playlists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(),
    playlistName: text("playlist_name").notNull(),
    playlistUrl: text("playlist_url"),
    playlistId: text("playlist_id"),
    curatorId: uuid("curator_id").references(() => curators.id, { onDelete: "set null" }),
    statedGenres: jsonb("stated_genres").$type<string[]>().notNull().default([]),
    statedMoods: jsonb("stated_moods").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("playlists_user_platform_id_idx").on(t.userId, t.platform, t.playlistId)],
);

export const submissionRoutes = pgTable("submission_routes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  playlistId: uuid("playlist_id").references(() => playlists.id, { onDelete: "cascade" }),
  curatorId: uuid("curator_id").references(() => curators.id, { onDelete: "set null" }),
  url: text("url"),
  email: text("email"),
  tier: text("tier").notNull(),
  status: text("status").notNull(),
  costType: text("cost_type").notNull().default("unknown"),
  amount: numeric("amount", { precision: 10, scale: 2 }),
  currency: text("currency"),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evidence = pgTable("evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => researchJobs.id, { onDelete: "set null" }),
  songId: uuid("song_id").references(() => songs.id, { onDelete: "cascade" }),
  sourceUrl: text("source_url").notNull(),
  sourceType: text("source_type").notNull(),
  accessScope: text("access_scope").notNull(),
  usageScope: text("usage_scope").notNull(),
  provider: text("provider"),
  query: text("query"),
  title: text("title"),
  snippet: text("snippet"),
  excerpt: text("excerpt"),
  restrictedPointer: boolean("restricted_pointer").notNull().default(false),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

export const playlistMatches = pgTable("playlist_matches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  songId: uuid("song_id")
    .notNull()
    .references(() => songs.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => researchJobs.id, { onDelete: "set null" }),
  playlistId: uuid("playlist_id").references(() => playlists.id, { onDelete: "set null" }),
  curatorId: uuid("curator_id").references(() => curators.id, { onDelete: "set null" }),
  platform: text("platform").notNull(),
  playlistName: text("playlist_name").notNull(),
  playlistUrl: text("playlist_url"),
  externalPlaylistId: text("external_playlist_id"),
  curatorName: text("curator_name"),
  curatorWebsite: text("curator_website"),
  curatorInstagram: text("curator_instagram"),
  curatorTiktok: text("curator_tiktok"),
  publicSubmissionEmail: text("public_submission_email"),
  submissionUrl: text("submission_url"),
  bestActionUrl: text("best_action_url"),
  submissionTier: text("submission_tier").notNull(),
  submissionStatus: text("submission_status").notNull(),
  identityStatus: text("identity_status").notNull(),
  costType: text("cost_type").notNull().default("unknown"),
  costAmount: numeric("cost_amount", { precision: 10, scale: 2 }),
  costCurrency: text("cost_currency"),
  statedGenres: jsonb("stated_genres").$type<string[]>().notNull().default([]),
  statedMoods: jsonb("stated_moods").$type<string[]>().notNull().default([]),
  eligibilityNotes: jsonb("eligibility_notes").$type<string[]>().notNull().default([]),
  followerCount: integer("follower_count"),
  followerCountAsOf: timestamp("follower_count_as_of", { withTimezone: true }),
  fitScore: integer("fit_score").notNull(),
  actionabilityScore: integer("actionability_score").notNull(),
  confidenceScore: integer("confidence_score").notNull(),
  freshnessScore: integer("freshness_score").notNull(),
  totalScore: integer("total_score").notNull(),
  matchReason: text("match_reason").notNull(),
  flags: jsonb("flags").$type<string[]>().notNull().default([]),
  scoreReasons: jsonb("score_reasons").$type<string[]>().notNull().default([]),
  workflowStatus: text("workflow_status").notNull().default("new"),
  actionable: boolean("actionable").notNull().default(false),
  researchQueue: boolean("research_queue").notNull().default(false),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const matchEvidence = pgTable(
  "match_evidence",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => playlistMatches.id, { onDelete: "cascade" }),
    evidenceId: uuid("evidence_id")
      .notNull()
      .references(() => evidence.id, { onDelete: "cascade" }),
    claimType: text("claim_type").notNull(),
  },
  (t) => [uniqueIndex("match_evidence_pk").on(t.matchId, t.evidenceId, t.claimType)],
);

export const trendResults = pgTable("trend_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  songId: uuid("song_id")
    .notNull()
    .references(() => songs.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => researchJobs.id, { onDelete: "set null" }),
  trendName: text("trend_name").notNull(),
  platform: text("platform").notNull(),
  sourceUrls: jsonb("source_urls").$type<string[]>().notNull().default([]),
  observedAt: timestamp("observed_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  label: text("label").notNull(),
  whyFits: text("why_fits").notNull(),
  confidence: text("confidence").notNull(),
  videoConcept: text("video_concept").notNull(),
  openingHook: text("opening_hook").notNull(),
  sectionStartSec: doublePrecision("section_start_sec"),
  sectionEndSec: doublePrecision("section_end_sec"),
  captionIdea: text("caption_idea").notNull(),
  rightsNote: text("rights_note").notNull(),
  fitScore: integer("fit_score").notNull(),
  evidenceIds: jsonb("evidence_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const audienceSegments = pgTable("audience_segments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  songId: uuid("song_id")
    .notNull()
    .references(() => songs.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => researchJobs.id, { onDelete: "set null" }),
  listenerType: text("listener_type").notNull(),
  musicStyles: jsonb("music_styles").$type<string[]>().notNull().default([]),
  aesthetics: jsonb("aesthetics").$type<string[]>().notNull().default([]),
  comparableArtists: jsonb("comparable_artists").$type<string[]>().notNull().default([]),
  interests: jsonb("interests").$type<string[]>().notNull().default([]),
  communities: jsonb("communities").$type<string[]>().notNull().default([]),
  platforms: jsonb("platforms").$type<string[]>().notNull().default([]),
  regions: jsonb("regions").$type<{ region: string; rationale: string }[]>().notNull().default([]),
  strategy: text("strategy").notNull(),
  evidenceUrls: jsonb("evidence_urls").$type<string[]>().notNull().default([]),
  hypotheses: jsonb("hypotheses").$type<string[]>().notNull().default([]),
  observedFacts: jsonb("observed_facts").$type<string[]>().notNull().default([]),
  confidence: text("confidence").notNull(),
  testIdea: text("test_idea").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  defaultBudgetUsd: numeric("default_budget_usd", { precision: 10, scale: 4 }).notNull().default("3"),
  defaultDepth: text("default_depth").notNull().default("standard"),
  freeOnly: boolean("free_only").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const providerUsage = pgTable("provider_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => researchJobs.id, { onDelete: "set null" }),
  provider: text("provider").notNull(),
  operation: text("operation").notNull(),
  requestId: text("request_id"),
  idempotencyKey: text("idempotency_key").notNull(),
  reservedUsd: numeric("reserved_usd", { precision: 10, scale: 6 }).notNull(),
  actualUsd: numeric("actual_usd", { precision: 10, scale: 6 }),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const urlCache = pgTable(
  "url_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    canonicalUrl: text("canonical_url").notNull(),
    statusCode: integer("status_code"),
    finalUrl: text("final_url"),
    contentType: text("content_type"),
    textExcerpt: text("text_excerpt"),
    blockedReason: text("blocked_reason"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("url_cache_canonical_idx").on(t.canonicalUrl)],
);
