import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const segments = await db()
      .select()
      .from(schema.audienceSegments)
      .where(and(eq(schema.audienceSegments.songId, id), eq(schema.audienceSegments.userId, user.id)));
    return Response.json({ segments });
  } catch (err) {
    return jsonError(err);
  }
}
