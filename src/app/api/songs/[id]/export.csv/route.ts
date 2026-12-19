import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

function csv(value: unknown) {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const leads = await db()
      .select()
      .from(schema.playlistMatches)
      .where(and(eq(schema.playlistMatches.songId, id), eq(schema.playlistMatches.userId, user.id)));
    const header = [
      "playlistName",
      "playlistUrl",
      "curatorName",
      "submissionUrl",
      "publicSubmissionEmail",
      "submissionTier",
      "submissionStatus",
      "identityStatus",
      "fitScore",
      "totalScore",
      "costType",
      "workflowStatus",
      "checkedAt",
    ];
    const lines = [
      header.join(","),
      ...leads
        .filter((l) => l.actionable || l.researchQueue)
        .map((l) =>
          [
            l.playlistName,
            l.playlistUrl,
            l.curatorName,
            l.submissionUrl,
            l.publicSubmissionEmail,
            l.submissionTier,
            l.submissionStatus,
            l.identityStatus,
            l.fitScore,
            l.totalScore,
            l.costType,
            l.workflowStatus,
            l.checkedAt.toISOString(),
          ]
            .map(csv)
            .join(","),
        ),
    ];
    return new Response(lines.join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="playlist-leads.csv"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
