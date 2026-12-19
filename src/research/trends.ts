import { z } from "zod";
import { db, schema } from "@/db";
import { remainingBudget } from "@/lib/budget";
import { addJobEvent } from "@/lib/jobs";
import { extractJson } from "@/providers/openai";
import { SafePageFetcher } from "@/providers/page-fetch";
import { SerpApiSearchProvider } from "@/providers/serpapi";
import type { SongProfile } from "@/schemas/song-profile";

const trendSchema = z.object({
  trends: z.array(
    z.object({
      trendName: z.string(),
      platform: z.string(),
      sourceUrls: z.array(z.string()),
      publishedAt: z.string().nullable(),
      label: z.enum(["dated", "evergreen idea", "unverified"]),
      whyFits: z.string(),
      confidence: z.enum(["low", "medium", "high"]),
      videoConcept: z.string(),
      openingHook: z.string(),
      sectionStartSec: z.number().nullable(),
      sectionEndSec: z.number().nullable(),
      captionIdea: z.string(),
      rightsNote: z.string(),
      fitScore: z.number(),
    }),
  ),
});

const trendJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["trends"],
  properties: {
    trends: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "trendName",
          "platform",
          "sourceUrls",
          "publishedAt",
          "label",
          "whyFits",
          "confidence",
          "videoConcept",
          "openingHook",
          "sectionStartSec",
          "sectionEndSec",
          "captionIdea",
          "rightsNote",
          "fitScore",
        ],
        properties: {
          trendName: { type: "string" },
          platform: { type: "string" },
          sourceUrls: { type: "array", items: { type: "string" } },
          publishedAt: { type: ["string", "null"] },
          label: { type: "string", enum: ["dated", "evergreen idea", "unverified"] },
          whyFits: { type: "string" },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          videoConcept: { type: "string" },
          openingHook: { type: "string" },
          sectionStartSec: { type: ["number", "null"] },
          sectionEndSec: { type: ["number", "null"] },
          captionIdea: { type: "string" },
          rightsNote: { type: "string" },
          fitScore: { type: "number" },
        },
      },
    },
  },
} as const;

export async function runTrendResearch(opts: {
  userId: string;
  jobId: string;
  songId: string;
  profile: SongProfile;
  abortSignal: AbortSignal;
}) {
  const search = new SerpApiSearchProvider();
  const pages = new SafePageFetcher();
  const queries = [
    `${opts.profile.primaryGenres[0] ?? "indie"} tiktok trend 2026`,
    `${opts.profile.aesthetics[0] ?? opts.profile.moods[0]?.label ?? "night drive"} video edit trend`,
    `${opts.profile.listeningContexts[0] ?? "late night"} reels format music`,
    `${opts.profile.searchTerms[0] ?? "indie pop"} youtube shorts trend`,
  ];
  const evidence: Array<{ url: string; title: string; snippet: string; date: string | null; excerpt: string }> = [];
  for (const query of queries) {
    const hits = await search.search(query, {
      userId: opts.userId,
      jobId: opts.jobId,
      remainingBudgetUsd: await remainingBudget(opts.jobId),
      abortSignal: opts.abortSignal,
      permissions: { allowApify: false, allowSpotifyApi: false, allowSocialFetch: false },
    });
    for (const hit of hits.slice(0, 4)) {
      const page = await pages.fetchPage(hit.url, {
        userId: opts.userId,
        jobId: opts.jobId,
        remainingBudgetUsd: await remainingBudget(opts.jobId),
        abortSignal: opts.abortSignal,
        permissions: { allowApify: false, allowSpotifyApi: false, allowSocialFetch: false },
      });
      evidence.push({
        url: hit.url,
        title: hit.title,
        snippet: hit.snippet,
        date: hit.date ?? null,
        excerpt: page.restrictedPointer ? hit.snippet : page.text.slice(0, 1500),
      });
      await db().insert(schema.evidence).values({
        userId: opts.userId,
        jobId: opts.jobId,
        songId: opts.songId,
        sourceUrl: hit.url,
        sourceType: "trend",
        accessScope: page.restrictedPointer ? "indexed_snippet_only" : "public_web",
        usageScope: "research_extraction",
        provider: "serpapi",
        query,
        title: hit.title,
        snippet: hit.snippet,
        excerpt: page.restrictedPointer ? hit.snippet : page.text.slice(0, 1500),
        restrictedPointer: page.restrictedPointer,
      });
    }
  }

  if (!evidence.length) {
    await addJobEvent(opts.jobId, "No trend sources retrieved");
    return 0;
  }

  const parsed = await extractJson({
    userId: opts.userId,
    jobId: opts.jobId,
    modelKind: "astra",
    schemaName: "trend_results",
    jsonSchema: trendJsonSchema as unknown as Record<string, unknown>,
    zodSchema: trendSchema,
    instructions:
      "Propose 5-15 song-relevant content trends only when the supplied sources support them. If a source has no date, label evergreen idea or unverified. Never invent popularity metrics. Concepts must be original. Include a rights note that third-party creative work must not be downloaded or reposted.",
    input: JSON.stringify({ profile: opts.profile, evidence }),
    abortSignal: opts.abortSignal,
    idempotencyKey: `trends:${opts.jobId}`,
  });

  for (const trend of parsed.trends.slice(0, 15)) {
    const dated = Boolean(trend.publishedAt);
    await db().insert(schema.trendResults).values({
      userId: opts.userId,
      songId: opts.songId,
      jobId: opts.jobId,
      trendName: trend.trendName,
      platform: trend.platform,
      sourceUrls: trend.sourceUrls,
      publishedAt: dated ? new Date(trend.publishedAt!) : null,
      observedAt: new Date(),
      label: dated ? trend.label : trend.label === "dated" ? "unverified" : trend.label,
      whyFits: trend.whyFits,
      confidence: trend.confidence,
      videoConcept: trend.videoConcept,
      openingHook: trend.openingHook,
      sectionStartSec: trend.sectionStartSec,
      sectionEndSec: trend.sectionEndSec,
      captionIdea: trend.captionIdea,
      rightsNote: trend.rightsNote,
      fitScore: Math.max(0, Math.min(100, Math.round(trend.fitScore))),
    });
  }
  await addJobEvent(opts.jobId, "Trend research finished", { count: parsed.trends.length });
  return parsed.trends.length;
}
