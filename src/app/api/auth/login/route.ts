import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, jsonError, verifyPassword } from "@/lib/auth";

const bodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const users = await db().select().from(schema.users).where(eq(schema.users.email, body.email.toLowerCase())).limit(1);
    const user = users[0];
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      return Response.json({ error: "Invalid email or password" }, { status: 401 });
    }
    await createSession(user.id);
    return Response.json({ user: { id: user.id, email: user.email } });
  } catch (err) {
    return jsonError(err);
  }
}
