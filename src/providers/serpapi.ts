import { reserveSpend, settleSpend } from "@/lib/budget";
import { serpUsdPerSearch } from "@/lib/costs";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";
import type { ProviderContext, SearchHit, SearchProvider } from "./types";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export class SerpApiSearchProvider implements SearchProvider {
  async search(query: string, ctx: ProviderContext, opts?: { gl?: string; hl?: string }): Promise<SearchHit[]> {
    const key = env().SERPAPI_API_KEY;
    if (!key) throw new Error("SERPAPI_API_KEY is not configured");
    if (ctx.abortSignal.aborted) throw new Error("Job cancelled");

    const idempotencyKey = `serp:${ctx.jobId}:${query}:${opts?.gl ?? ""}:${opts?.hl ?? ""}`;
    const reserved = await reserveSpend({
      userId: ctx.userId,
      jobId: ctx.jobId,
      provider: "serpapi",
      operation: "google_search",
      idempotencyKey,
      usd: serpUsdPerSearch(),
    });
    if (reserved.status === "completed") {
      return [];
    }

    const params = new URLSearchParams({
      engine: "google",
      q: query,
      api_key: key,
      num: "10",
      hl: opts?.hl ?? "en",
    });
    if (opts?.gl) params.set("gl", opts.gl);

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
          signal: ctx.abortSignal,
        });
        if (res.status === 401 || res.status === 403) {
          await settleSpend({ idempotencyKey, jobId: ctx.jobId, actualUsd: 0, status: "failed" });
          throw new Error(`SerpApi auth failed (${res.status})`);
        }
        if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
        const json = (await res.json()) as {
          error?: string;
          search_metadata?: { id?: string };
          organic_results?: Array<{ title?: string; link?: string; snippet?: string; displayed_link?: string; date?: string }>;
        };
        if (json.error) throw new Error(json.error);
        const hits: SearchHit[] = (json.organic_results ?? [])
          .filter((r) => r.link)
          .map((r) => ({
            title: r.title ?? "",
            url: r.link!,
            snippet: r.snippet ?? "",
            displayedLink: r.displayed_link,
            date: r.date ?? null,
          }));
        await settleSpend({
          idempotencyKey,
          jobId: ctx.jobId,
          actualUsd: serpUsdPerSearch(),
          requestId: json.search_metadata?.id ?? null,
          status: "completed",
        });
        return hits;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("SerpApi failed");
        if (ctx.abortSignal.aborted) break;
        const wait = 400 * 2 ** attempt + Math.floor(Math.random() * 200);
        log("warn", "serpapi retry", { attempt, query, error: lastError.message });
        await sleep(wait);
      }
    }
    await settleSpend({ idempotencyKey, jobId: ctx.jobId, actualUsd: 0, status: "failed" });
    throw lastError ?? new Error("SerpApi failed");
  }
}
