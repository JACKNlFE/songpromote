import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { estimateAudioUsd } from "@/lib/costs";
import { enqueueJob } from "@/lib/jobs";
import { providerStatus } from "@/lib/env";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    if (!providerStatus().openai) {
      return Response.json({ error: "OPENAI_API_KEY is required for native audio analysis" }, { status: 503 });
    }
    const songs = await db()
      .select()
      .from(schema.songs)
      .where(and(eq(schema.songs.id, id), eq(schema.songs.userId, user.id)))
      .limit(1);
    const song = songs[0];
    if (!song || song.deletedAt) return Response.json({ error: "Not found" }, { status: 404 });
    const budget = Math.max(0.25, estimateAudioUsd(song.durationSec ?? 180) * 3);
    const job = await enqueueJob({
      userId: user.id,
      songId: song.id,
      type: "analyze",
      branches: [],
      depth: "standard",
      budgetUsd: budget.toFixed(4),
      caps: { maxUsd: budget, maxQueries: 0, maxCandidates: 0, maxFetches: 0, maxMinutes: 8 },
    });
    await db().update(schema.songs).set({ status: "analyzing" }).where(eq(schema.songs.id, song.id));
    return Response.json({ jobId: job.id });
  } catch (err) {
    return jsonError(err);
  }
}
