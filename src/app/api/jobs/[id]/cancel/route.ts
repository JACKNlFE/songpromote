import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const updated = await db()
      .update(schema.researchJobs)
      .set({ cancelRequested: true })
      .where(and(eq(schema.researchJobs.id, id), eq(schema.researchJobs.userId, user.id)))
      .returning();
    if (!updated[0]) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ job: updated[0] });
  } catch (err) {
    return jsonError(err);
  }
}
