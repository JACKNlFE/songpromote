import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export async function addJobEvent(jobId: string, message: string, data?: unknown, level = "info") {
  await db().insert(schema.jobEvents).values({
    jobId,
    message,
    data: data ?? null,
    level,
  });
}

export async function enqueueJob(values: typeof schema.researchJobs.$inferInsert) {
  const rows = await db().insert(schema.researchJobs).values(values).returning();
  return rows[0];
}

export async function claimJob(workerId: string) {
  const now = new Date();
  const leaseUntil = new Date(Date.now() + 60_000);
  const candidates = await db()
    .select()
    .from(schema.researchJobs)
    .where(
      or(
        eq(schema.researchJobs.status, "queued"),
        and(eq(schema.researchJobs.status, "running"), lt(schema.researchJobs.leaseExpiresAt, now)),
      ),
    )
    .limit(5);

  for (const job of candidates) {
    const updated = await db()
      .update(schema.researchJobs)
      .set({
        status: "running",
        leaseOwner: workerId,
        leaseExpiresAt: leaseUntil,
        startedAt: job.startedAt ?? now,
        attempts: sql`${schema.researchJobs.attempts} + 1`,
      })
      .where(
        and(
          eq(schema.researchJobs.id, job.id),
          or(
            eq(schema.researchJobs.status, "queued"),
            and(eq(schema.researchJobs.status, "running"), lt(schema.researchJobs.leaseExpiresAt, now)),
            isNull(schema.researchJobs.leaseExpiresAt),
          ),
        ),
      )
      .returning();
    if (updated[0]) return updated[0];
  }
  return null;
}

export async function heartbeat(jobId: string, workerId: string) {
  await db()
    .update(schema.researchJobs)
    .set({ leaseExpiresAt: new Date(Date.now() + 60_000) })
    .where(and(eq(schema.researchJobs.id, jobId), eq(schema.researchJobs.leaseOwner, workerId)));
}

export async function finishJob(
  jobId: string,
  status: "completed" | "failed" | "cancelled" | "partial",
  extra?: { error?: string; coverage?: unknown },
) {
  await db()
    .update(schema.researchJobs)
    .set({
      status,
      error: extra?.error ?? null,
      coverage: extra?.coverage ?? undefined,
      finishedAt: new Date(),
      leaseOwner: null,
      leaseExpiresAt: null,
    })
    .where(eq(schema.researchJobs.id, jobId));
}

export async function isCancelled(jobId: string) {
  const rows = await db()
    .select({ cancelRequested: schema.researchJobs.cancelRequested })
    .from(schema.researchJobs)
    .where(eq(schema.researchJobs.id, jobId))
    .limit(1);
  return Boolean(rows[0]?.cancelRequested);
}
