import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { songProfileSchema } from "@/schemas/song-profile";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const rows = await db()
      .select()
      .from(schema.songProfiles)
      .where(and(eq(schema.songProfiles.songId, id), eq(schema.songProfiles.userId, user.id)))
      .orderBy(desc(schema.songProfiles.createdAt))
      .limit(1);
    if (!rows[0]) return Response.json({ profile: null });
    return Response.json({ profile: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const body = songProfileSchema.parse(await request.json());
    const rows = await db()
      .select()
      .from(schema.songProfiles)
      .where(and(eq(schema.songProfiles.songId, id), eq(schema.songProfiles.userId, user.id)))
      .limit(1);
    if (!rows[0]) return Response.json({ error: "Profile not found" }, { status: 404 });
    const updated = await db()
      .update(schema.songProfiles)
      .set({ userCorrections: body, profileJson: body, updatedAt: new Date() })
      .where(eq(schema.songProfiles.id, rows[0].id))
      .returning();
    return Response.json({ profile: updated[0] });
  } catch (err) {
    return jsonError(err);
  }
}
