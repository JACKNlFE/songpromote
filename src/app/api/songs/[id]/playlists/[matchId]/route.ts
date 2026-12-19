import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

const bodySchema = z.object({
  workflowStatus: z.enum(["new", "saved", "submitted_manually", "accepted", "declined", "ignore", "follow_up"]),
});

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string; matchId: string }> }) {
  try {
    const user = await requireUser();
    const { id, matchId } = await ctx.params;
    const body = bodySchema.parse(await request.json());
    const updated = await db()
      .update(schema.playlistMatches)
      .set({ workflowStatus: body.workflowStatus, updatedAt: new Date() })
      .where(
        and(
          eq(schema.playlistMatches.id, matchId),
          eq(schema.playlistMatches.songId, id),
          eq(schema.playlistMatches.userId, user.id),
        ),
      )
      .returning();
    if (!updated[0]) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ lead: updated[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string; matchId: string }> }) {
  try {
    const user = await requireUser();
    const { id, matchId } = await ctx.params;
    const rows = await db()
      .select()
      .from(schema.playlistMatches)
      .where(
        and(
          eq(schema.playlistMatches.id, matchId),
          eq(schema.playlistMatches.songId, id),
          eq(schema.playlistMatches.userId, user.id),
        ),
      )
      .limit(1);
    if (!rows[0]) return Response.json({ error: "Not found" }, { status: 404 });
    const links = await db()
      .select({
        claimType: schema.matchEvidence.claimType,
        evidence: schema.evidence,
      })
      .from(schema.matchEvidence)
      .innerJoin(schema.evidence, eq(schema.matchEvidence.evidenceId, schema.evidence.id))
      .where(eq(schema.matchEvidence.matchId, matchId));
    const songEvidence = await db()
      .select()
      .from(schema.evidence)
      .where(and(eq(schema.evidence.songId, id), eq(schema.evidence.userId, user.id)));
    return Response.json({
      lead: rows[0],
      evidence: links.length ? links.map((l) => l.evidence) : songEvidence.filter((e) => rows[0].playlistUrl && e.excerpt?.includes(rows[0].playlistName)),
    });
  } catch (err) {
    return jsonError(err);
  }
}
