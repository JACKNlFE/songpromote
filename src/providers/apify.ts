import { env } from "@/lib/env";
import type { ProviderContext } from "./types";

export async function runApprovedApifyActor(
  actorId: string,
  input: Record<string, unknown>,
  ctx: ProviderContext,
) {
  const e = env();
  if (e.ENABLE_APIFY !== "true") {
    throw new Error("Apify is disabled");
  }
  if (!ctx.permissions.allowApify) {
    throw new Error("Apify is not permitted for this job");
  }
  const allowed = (e.APIFY_ALLOWED_ACTOR_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowed.includes(actorId)) {
    throw new Error("Apify actor is not on the allowlist");
  }
  if (!e.APIFY_TOKEN) throw new Error("APIFY_TOKEN is not configured");

  const start = await fetch(`https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/runs?token=${e.APIFY_TOKEN}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: ctx.abortSignal,
  });
  if (start.status === 401 || start.status === 403) {
    throw new Error("Apify authentication failed");
  }
  if (!start.ok) throw new Error(`Apify start failed (${start.status})`);
  const run = (await start.json()) as { data?: { id?: string; defaultDatasetId?: string } };
  const runId = run.data?.id;
  if (!runId) throw new Error("Apify run id missing");

  for (let i = 0; i < 30; i++) {
    if (ctx.abortSignal.aborted) throw new Error("Job cancelled");
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${e.APIFY_TOKEN}`, {
      signal: ctx.abortSignal,
    });
    const body = (await poll.json()) as { data?: { status?: string; defaultDatasetId?: string } };
    if (body.data?.status === "SUCCEEDED") {
      const datasetId = body.data.defaultDatasetId;
      const items = await fetch(
        `https://api.apify.com/v2/datasets/${datasetId}/items?token=${e.APIFY_TOKEN}&format=json`,
        { signal: ctx.abortSignal },
      );
      return items.json();
    }
    if (body.data?.status === "FAILED" || body.data?.status === "ABORTED") {
      throw new Error(`Apify run ${body.data.status}`);
    }
  }
  throw new Error("Apify run timed out");
}
