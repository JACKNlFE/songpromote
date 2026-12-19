import { z } from "zod";
import { db, schema } from "@/db";
import { remainingBudget } from "@/lib/budget";
import { addJobEvent } from "@/lib/jobs";
import { extractJson } from "@/providers/openai";
import { SafePageFetcher } from "@/providers/page-fetch";
import { SerpApiSearchProvider } from "@/providers/serpapi";
import type { SongProfile } from "@/schemas/song-profile";

const audienceSchema = z.object({
  segments: z.array(
    z.object({
      listenerType: z.string(),
      musicStyles: z.array(z.string()),
      aesthetics: z.array(z.string()),
      comparableArtists: z.array(z.string()),
      interests: z.array(z.string()),
      communities: z.array(z.string()),
      platforms: z.array(z.string()),
      regions: z.array(z.object({ region: z.string(), rationale: z.string() })),
      strategy: z.string(),
      evidenceUrls: z.array(z.string()),
      hypotheses: z.array(z.string()),
      observedFacts: z.array(z.string()),
      confidence: z.enum(["low", "medium", "high"]),
      testIdea: z.string(),
    }),
  ),
});

const audienceJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["segments"],
  properties: {
    segments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "listenerType",
          "musicStyles",
          "aesthetics",
          "comparableArtists",
          "interests",
          "communities",
          "platforms",
          "regions",
          "strategy",
          "evidenceUrls",
          "hypotheses",
          "observedFacts",
          "confidence",
          "testIdea",
        ],
        properties: {
          listenerType: { type: "string" },
          musicStyles: { type: "array", items: { type: "string" } },
          aesthetics: { type: "array", items: { type: "string" } },
          comparableArtists: { type: "array", items: { type: "string" } },
          interests: { type: "array", items: { type: "string" } },
          communities: { type: "array", items: { type: "string" } },
          platforms: { type: "array", items: { type: "string" } },
          regions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["region", "rationale"],
              properties: { region: { type: "string" }, rationale: { type: "string" } },
            },
          },
          strategy: { type: "string" },
          evidenceUrls: { type: "array", items: { type: "string" } },
          hypotheses: { type: "array", items: { type: "string" } },
          observedFacts: { type: "array", items: { type: "string" } },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          testIdea: { type: "string" },
        },
      },
    },
  },
} as const;

export async function runAudienceResearch(opts: {
  userId: string;
  jobId: string;
  songId: string;
  profile: SongProfile;
  abortSignal: AbortSignal;
}) {
  const search = new SerpApiSearchProvider();
  const pages = new SafePageFetcher();
  const queries = [
    `${opts.profile.primaryGenres[0] ?? "indie"} music scene community`,
    `${opts.profile.culturalAssociations[0]?.label ?? opts.profile.aesthetics[0] ?? "indie"} listeners`,
    `${opts.profile.listeningContexts[0] ?? "night drive"} playlist culture`,
  ];
  const evidence: Array<{ url: string; title: string; snippet: string; excerpt: string }> = [];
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
        excerpt: page.restrictedPointer ? hit.snippet : page.text.slice(0, 1200),
      });
      await db().insert(schema.evidence).values({
        userId: opts.userId,
        jobId: opts.jobId,
        songId: opts.songId,
        sourceUrl: hit.url,
        sourceType: "audience",
        accessScope: page.restrictedPointer ? "indexed_snippet_only" : "public_web",
        usageScope: "research_extraction",
        provider: "serpapi",
        query,
        title: hit.title,
        snippet: hit.snippet,
        excerpt: page.restrictedPointer ? hit.snippet : page.text.slice(0, 1200),
        restrictedPointer: page.restrictedPointer,
      });
    }
  }

  const parsed = await extractJson({
    userId: opts.userId,
    jobId: opts.jobId,
    modelKind: "astra",
    schemaName: "audience_segments",
    jsonSchema: audienceJsonSchema as unknown as Record<string, unknown>,
    zodSchema: audienceSchema,
    instructions:
      "Create 3-8 listener segments. Separate observed facts from hypotheses. Do not infer sensitive traits or claim the song reveals age, gender or geography. Comparable artists are hypotheses unless a source states them. Suggest measurable tests using the artist's own analytics.",
    input: JSON.stringify({ profile: opts.profile, evidence }),
    abortSignal: opts.abortSignal,
    idempotencyKey: `audiences:${opts.jobId}`,
  });

  for (const segment of parsed.segments.slice(0, 8)) {
    await db().insert(schema.audienceSegments).values({
      userId: opts.userId,
      songId: opts.songId,
      jobId: opts.jobId,
      ...segment,
    });
  }
  await addJobEvent(opts.jobId, "Audience research finished", { count: parsed.segments.length });
  return parsed.segments.length;
}
