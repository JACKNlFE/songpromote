import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const rows = await db()
      .select()
      .from(schema.evidence)
      .where(and(eq(schema.evidence.songId, id), eq(schema.evidence.userId, user.id)))
      .orderBy(desc(schema.evidence.retrievedAt));
    return Response.json({ evidence: rows });
  } catch (err) {
    return jsonError(err);
  }
}
