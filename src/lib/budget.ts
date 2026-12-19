import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, num } from "./env";

export class BudgetExceededError extends Error {
  constructor(message = "Research budget reached; no new paid calls will start") {
    super(message);
    this.name = "BudgetExceededError";
  }
}

export async function reserveSpend(opts: {
  userId: string;
  jobId: string;
  provider: string;
  operation: string;
  idempotencyKey: string;
  usd: number;
}) {
  const existing = await db()
    .select()
    .from(schema.providerUsage)
    .where(eq(schema.providerUsage.idempotencyKey, opts.idempotencyKey))
    .limit(1);
  if (existing[0]) return existing[0];

  const jobs = await db().select().from(schema.researchJobs).where(eq(schema.researchJobs.id, opts.jobId)).limit(1);
  const job = jobs[0];
  if (!job) throw new Error("Job not found");
  if (job.cancelRequested) throw new Error("Job cancelled");

  const spent = Number(job.spentUsd) + Number(job.reservedUsd);
  if (spent + opts.usd > Number(job.budgetUsd) + 1e-9) {
    throw new BudgetExceededError();
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const daily = await db()
    .select({ total: sql<string>`coalesce(sum(${schema.providerUsage.reservedUsd}), 0)` })
    .from(schema.providerUsage)
    .where(gte(schema.providerUsage.createdAt, startOfDay));
  const dailyCap = num(env().GLOBAL_DAILY_USD_CAP, 25);
  if (Number(daily[0]?.total ?? 0) + opts.usd > dailyCap) {
    throw new BudgetExceededError("Global daily spend cap reached");
  }

  const inserted = await db()
    .insert(schema.providerUsage)
    .values({
      userId: opts.userId,
      jobId: opts.jobId,
      provider: opts.provider,
      operation: opts.operation,
      idempotencyKey: opts.idempotencyKey,
      reservedUsd: opts.usd.toFixed(6),
      status: "reserved",
    })
    .returning();

  await db()
    .update(schema.researchJobs)
    .set({ reservedUsd: sql`${schema.researchJobs.reservedUsd} + ${opts.usd}` })
    .where(eq(schema.researchJobs.id, opts.jobId));

  return inserted[0];
}

export async function settleSpend(opts: {
  idempotencyKey: string;
  jobId: string;
  actualUsd: number | null;
  requestId?: string | null;
  status: "completed" | "failed";
}) {
  const rows = await db()
    .select()
    .from(schema.providerUsage)
    .where(eq(schema.providerUsage.idempotencyKey, opts.idempotencyKey))
    .limit(1);
  const row = rows[0];
  if (!row || row.status !== "reserved") return;
  const reserved = Number(row.reservedUsd);
  const actual = opts.actualUsd ?? reserved;
  await db()
    .update(schema.providerUsage)
    .set({
      actualUsd: actual.toFixed(6),
      requestId: opts.requestId ?? null,
      status: opts.status,
    })
    .where(eq(schema.providerUsage.id, row.id));
  await db()
    .update(schema.researchJobs)
    .set({
      reservedUsd: sql`greatest(${schema.researchJobs.reservedUsd} - ${reserved}, 0)`,
      spentUsd: sql`${schema.researchJobs.spentUsd} + ${opts.status === "completed" ? actual : 0}`,
    })
    .where(and(eq(schema.researchJobs.id, opts.jobId)));
}

export async function remainingBudget(jobId: string) {
  const jobs = await db().select().from(schema.researchJobs).where(eq(schema.researchJobs.id, jobId)).limit(1);
  const job = jobs[0];
  if (!job) return 0;
  return Number(job.budgetUsd) - Number(job.spentUsd) - Number(job.reservedUsd);
}
