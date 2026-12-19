import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { remainingBudget } from "@/lib/budget";
import { SafePageFetcher } from "@/providers/page-fetch";
import { classifyPageText } from "@/providers/verifier";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const rows = await db()
      .select()
      .from(schema.playlistMatches)
      .where(and(eq(schema.playlistMatches.id, id), eq(schema.playlistMatches.userId, user.id)))
      .limit(1);
    const lead = rows[0];
    if (!lead) return Response.json({ error: "Not found" }, { status: 404 });
    const url = lead.submissionUrl || lead.bestActionUrl;
    if (!url || url.startsWith("mailto:")) {
      return Response.json({ error: "No retrievable submission URL to recheck" }, { status: 400 });
    }
    const pages = new SafePageFetcher();
    const page = await pages.fetchPage(url, {
      userId: user.id,
      jobId: lead.jobId ?? lead.id,
      remainingBudgetUsd: lead.jobId ? await remainingBudget(lead.jobId) : 0,
      abortSignal: AbortSignal.timeout(15_000),
      permissions: { allowApify: false, allowSpotifyApi: false, allowSocialFetch: false },
    });
    const classified = classifyPageText(page.text, page.finalUrl, page);
    const updated = await db()
      .update(schema.playlistMatches)
      .set({
        submissionStatus: classified.status,
        submissionTier: classified.tier,
        flags: classified.flags,
        checkedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.playlistMatches.id, lead.id))
      .returning();
    return Response.json({ lead: updated[0], verification: classified });
  } catch (err) {
    return jsonError(err);
  }
}
