import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const trends = await db()
      .select()
      .from(schema.trendResults)
      .where(and(eq(schema.trendResults.songId, id), eq(schema.trendResults.userId, user.id)))
      .orderBy(desc(schema.trendResults.fitScore));
    return Response.json({ trends });
  } catch (err) {
    return jsonError(err);
  }
}
