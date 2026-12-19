import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { jsonError, requireUser } from "@/lib/auth";
import { deleteAudio } from "@/lib/storage";

async function loadSong(userId: string, id: string) {
  const rows = await db()
    .select()
    .from(schema.songs)
    .where(and(eq(schema.songs.id, id), eq(schema.songs.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const song = await loadSong(user.id, id);
    if (!song || song.deletedAt) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ song });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const song = await loadSong(user.id, id);
    if (!song) return Response.json({ error: "Not found" }, { status: 404 });
    if (song.audioStorageKey) await deleteAudio(song.audioStorageKey);
    await db()
      .update(schema.songs)
      .set({ deletedAt: new Date(), audioStorageKey: null, status: "deleted" })
      .where(eq(schema.songs.id, song.id));
    return Response.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
