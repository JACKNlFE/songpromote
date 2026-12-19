import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { validateAudio } from "@/lib/audio";
import { env, num } from "@/lib/env";
import { putAudio, sha256 } from "@/lib/storage";

export async function GET() {
  try {
    const user = await requireUser();
    const songs = await db()
      .select()
      .from(schema.songs)
      .where(eq(schema.songs.userId, user.id))
      .orderBy(desc(schema.songs.createdAt));
    return Response.json({ songs: songs.filter((s) => !s.deletedAt) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const form = await request.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) {
      return Response.json({ error: "Audio file is required" }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const validated = await validateAudio(bytes);
    const hash = sha256(bytes);
    const key = await putAudio(user.id, bytes, validated.ext);
    const retentionHours = num(env().AUDIO_RETENTION_HOURS, 24);
    const comparableArtists = String(form.get("comparableArtists") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const targetRegions = String(form.get("targetRegions") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const genreExclusions = String(form.get("genreExclusions") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const inserted = await db()
      .insert(schema.songs)
      .values({
        userId: user.id,
        title: String(form.get("title") ?? "") || file.name,
        artist: String(form.get("artist") ?? "") || null,
        spotifyTrackUrl: String(form.get("spotifyTrackUrl") ?? "") || null,
        releaseDate: String(form.get("releaseDate") ?? "") || null,
        releaseStatus: String(form.get("releaseStatus") ?? "") || null,
        comparableArtists,
        targetRegions,
        genreExclusions,
        freeOnly: String(form.get("freeOnly") ?? "true") !== "false",
        allowPaidReview: String(form.get("allowPaidReview") ?? "false") === "true",
        audioStorageKey: key,
        audioHash: hash,
        audioMime: validated.mime,
        audioBytes: validated.bytes,
        durationSec: validated.durationSec,
        audioExpiresAt: new Date(Date.now() + retentionHours * 60 * 60 * 1000),
        status: "uploaded",
      })
      .returning();
    return Response.json({ song: inserted[0] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    if (/MP3|WAV|duration|limit|accepted/.test(message)) {
      return Response.json({ error: message }, { status: 400 });
    }
    return jsonError(err);
  }
}
