import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { capsForDepth } from "@/lib/costs";
import { enqueueJob } from "@/lib/jobs";
import { providerStatus } from "@/lib/env";

const bodySchema = z.object({
  branches: z.array(z.enum(["playlists", "trends", "audiences"])).default(["playlists"]),
  depth: z.enum(["quick", "standard", "deep"]).default("standard"),
  approveDeep: z.boolean().optional(),
  budgetUsd: z.number().positive().optional(),
});

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const status = providerStatus();
    if (!status.openai || !status.serpapi) {
      return Response.json(
        { error: "OPENAI_API_KEY and SERPAPI_API_KEY are required for live research" },
        { status: 503 },
      );
    }
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const songs = await db()
      .select()
      .from(schema.songs)
      .where(and(eq(schema.songs.id, id), eq(schema.songs.userId, user.id)))
      .limit(1);
    if (!songs[0] || songs[0].deletedAt) return Response.json({ error: "Not found" }, { status: 404 });
    const profiles = await db()
      .select()
      .from(schema.songProfiles)
      .where(and(eq(schema.songProfiles.songId, id), eq(schema.songProfiles.userId, user.id)))
      .limit(1);
    if (!profiles[0]) return Response.json({ error: "Analyze and review the song profile first" }, { status: 400 });
    const caps = capsForDepth(body.depth, Boolean(body.approveDeep));
    const budget = Math.min(body.budgetUsd ?? caps.maxUsd, caps.maxUsd);
    const branches = body.branches.includes("playlists") ? body.branches : ["playlists", ...body.branches];
    const job = await enqueueJob({
      userId: user.id,
      songId: id,
      type: "research",
      branches,
      depth: body.depth,
      budgetUsd: budget.toFixed(4),
      caps: { ...caps, maxUsd: budget },
    });
    return Response.json({ jobId: job.id, caps, budgetUsd: budget });
  } catch (err) {
    return jsonError(err);
  }
}
