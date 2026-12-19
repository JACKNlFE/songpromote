import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, num } from "@/lib/env";
import { addJobEvent, finishJob, isCancelled } from "@/lib/jobs";
import { log } from "@/lib/logger";
import { deleteAudio, getAudio } from "@/lib/storage";
import { analyzeAudioNative } from "@/providers/openai";
import { runAudienceResearch } from "@/research/audiences";
import { runPlaylistEngine } from "@/research/playlist-engine";
import { runTrendResearch } from "@/research/trends";
import { AUDIO_PROMPT_VERSION, songProfileSchema, type SongProfile } from "@/schemas/song-profile";
import type { JobCaps } from "@/lib/costs";

export async function processJob(job: typeof schema.researchJobs.$inferSelect, abortSignal: AbortSignal) {
  if (job.cancelRequested) {
    await finishJob(job.id, "cancelled");
    return;
  }
  if (job.type === "analyze") {
    await processAnalyze(job, abortSignal);
    return;
  }
  if (job.type === "research") {
    await processResearch(job, abortSignal);
    return;
  }
  if (job.type === "recheck") {
    await processResearch(job, abortSignal);
    return;
  }
  await finishJob(job.id, "failed", { error: `Unknown job type ${job.type}` });
}

async function processAnalyze(job: typeof schema.researchJobs.$inferSelect, abortSignal: AbortSignal) {
  const songs = await db().select().from(schema.songs).where(eq(schema.songs.id, job.songId)).limit(1);
  const song = songs[0];
  if (!song || song.deletedAt || !song.audioStorageKey || !song.audioHash) {
    await finishJob(job.id, "failed", { error: "Song audio is missing" });
    return;
  }
  const cached = await db()
    .select()
    .from(schema.songProfiles)
    .where(
      and(
        eq(schema.songProfiles.userId, job.userId),
        eq(schema.songProfiles.trackHash, song.audioHash),
        eq(schema.songProfiles.model, env().OPENAI_AUDIO_MODEL),
        eq(schema.songProfiles.promptVersion, AUDIO_PROMPT_VERSION),
      ),
    )
    .limit(1);
  if (cached[0]) {
    await db()
      .update(schema.songs)
      .set({ status: "profile_ready" })
      .where(eq(schema.songs.id, song.id));
    await addJobEvent(job.id, "Reused cached song profile");
    await finishJob(job.id, "completed");
    return;
  }

  const bytes = await getAudio(song.audioStorageKey);
  const notes = JSON.stringify({
    title: song.title,
    artist: song.artist,
    comparableArtists: song.comparableArtists,
    releaseStatus: song.releaseStatus,
  });
  const result = await analyzeAudioNative({
    userId: job.userId,
    jobId: job.id,
    bytes,
    filename: `track.${song.audioMime === "audio/wav" ? "wav" : "mp3"}`,
    mime: song.audioMime ?? "audio/mpeg",
    durationSec: song.durationSec ?? 180,
    metadataNotes: notes,
    abortSignal,
  });
  await db().insert(schema.songProfiles).values({
    songId: song.id,
    userId: job.userId,
    trackHash: song.audioHash,
    model: result.model,
    promptVersion: AUDIO_PROMPT_VERSION,
    profileJson: result.profile,
  });
  await db().update(schema.songs).set({ status: "profile_ready" }).where(eq(schema.songs.id, song.id));
  await addJobEvent(job.id, "Native audio analysis completed", { model: result.model });
  await finishJob(job.id, "completed");
}

async function loadProfile(songId: string, userId: string): Promise<SongProfile> {
  const rows = await db()
    .select()
    .from(schema.songProfiles)
    .where(and(eq(schema.songProfiles.songId, songId), eq(schema.songProfiles.userId, userId)))
    .limit(1);
  if (!rows[0]) throw new Error("Song profile is required before research");
  const merged = rows[0].userCorrections
    ? { ...(rows[0].profileJson as object), ...(rows[0].userCorrections as object) }
    : rows[0].profileJson;
  return songProfileSchema.parse(merged);
}

async function processResearch(job: typeof schema.researchJobs.$inferSelect, abortSignal: AbortSignal) {
  const songs = await db().select().from(schema.songs).where(eq(schema.songs.id, job.songId)).limit(1);
  const song = songs[0];
  if (!song) throw new Error("Song not found");
  const profile = await loadProfile(song.id, job.userId);
  const caps = job.caps as JobCaps;
  const branches = job.branches.length ? job.branches : ["playlists"];
  const coverage: Record<string, unknown> = {};
  const errors: string[] = [];

  if (branches.includes("playlists")) {
    try {
      coverage.playlists = await runPlaylistEngine({
        userId: job.userId,
        jobId: job.id,
        songId: song.id,
        profile,
        regions: song.targetRegions ?? [],
        exclusions: song.genreExclusions ?? [],
        freeOnly: song.freeOnly,
        maxQueries: caps.maxQueries,
        maxCandidates: caps.maxCandidates,
        maxFetches: caps.maxFetches,
        paths: ["submission", "playlist", "curator"],
        abortSignal,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "playlist research failed");
    }
  }
  if (branches.includes("trends")) {
    try {
      coverage.trends = await runTrendResearch({
        userId: job.userId,
        jobId: job.id,
        songId: song.id,
        profile,
        abortSignal,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "trend research failed");
    }
  }
  if (branches.includes("audiences")) {
    try {
      coverage.audiences = await runAudienceResearch({
        userId: job.userId,
        jobId: job.id,
        songId: song.id,
        profile,
        abortSignal,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "audience research failed");
    }
  }

  if (await isCancelled(job.id) || abortSignal.aborted) {
    await finishJob(job.id, "cancelled", { coverage });
    return;
  }
  await db().update(schema.songs).set({ status: "researched" }).where(eq(schema.songs.id, song.id));
  if (errors.length) {
    await finishJob(job.id, "partial", { error: errors.join("; "), coverage });
  } else {
    await finishJob(job.id, "completed", { coverage });
  }
}

export async function cleanupExpiredAudio() {
  const hours = num(env().AUDIO_RETENTION_HOURS, 24);
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
  const expired = await db()
    .select()
    .from(schema.songs)
    .where(lt(schema.songs.audioExpiresAt, new Date()));
  for (const song of expired) {
    if (song.audioStorageKey) await deleteAudio(song.audioStorageKey);
    await db()
      .update(schema.songs)
      .set({ audioStorageKey: null, audioExpiresAt: null })
      .where(eq(schema.songs.id, song.id));
  }
  void cutoff;
}
