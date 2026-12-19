import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const jobs = await db()
      .select()
      .from(schema.researchJobs)
      .where(and(eq(schema.researchJobs.id, id), eq(schema.researchJobs.userId, user.id)))
      .limit(1);
    if (!jobs[0]) return Response.json({ error: "Not found" }, { status: 404 });
    const events = await db()
      .select()
      .from(schema.jobEvents)
      .where(eq(schema.jobEvents.jobId, id))
      .orderBy(asc(schema.jobEvents.createdAt));
    return Response.json({ events });
  } catch (err) {
    return jsonError(err);
  }
}
