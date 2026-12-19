import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { compareLeads, type SubmissionTier } from "@/providers/ranker";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const url = new URL(request.url);
    const sort = url.searchParams.get("sort") === "fit" ? "fit" : "tier";
    const rows = await db()
      .select()
      .from(schema.playlistMatches)
      .where(and(eq(schema.playlistMatches.songId, id), eq(schema.playlistMatches.userId, user.id)))
      .orderBy(desc(schema.playlistMatches.totalScore));
    const leads = rows
      .map((row) => ({
        ...row,
        submissionTier: row.submissionTier as SubmissionTier,
      }))
      .sort((a, b) => compareLeads(a, b, sort));
    return Response.json({
      leads,
      counts: {
        verifiedOpen: leads.filter((l) => l.submissionStatus === "verified_open" && l.actionable).length,
        manualChecks: leads.filter((l) => l.submissionStatus === "manual_check_required").length,
        contactOnly: leads.filter((l) => l.submissionStatus === "contact_only").length,
        researchQueue: leads.filter((l) => l.researchQueue).length,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
