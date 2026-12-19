import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, hashPassword, jsonError } from "@/lib/auth";

const bodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const existing = await db().select().from(schema.users).where(eq(schema.users.email, body.email.toLowerCase())).limit(1);
    if (existing[0]) return Response.json({ error: "Email already registered" }, { status: 409 });
    const inserted = await db()
      .insert(schema.users)
      .values({ email: body.email.toLowerCase(), passwordHash: await hashPassword(body.password) })
      .returning({ id: schema.users.id, email: schema.users.email });
    await db().insert(schema.userPreferences).values({ userId: inserted[0].id });
    await createSession(inserted[0].id);
    return Response.json({ user: inserted[0] });
  } catch (err) {
    return jsonError(err);
  }
}
