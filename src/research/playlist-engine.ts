import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { remainingBudget } from "@/lib/budget";
import { addJobEvent, isCancelled } from "@/lib/jobs";
import { hostnameOf, isLinkHub } from "@/lib/urls";
import { extractDeterministic, extractWithModel } from "@/providers/extractor";
import { SafePageFetcher } from "@/providers/page-fetch";
import { rankLead, type IdentityStatus, type SubmissionStatus, type SubmissionTier } from "@/providers/ranker";
import { SerpApiSearchProvider } from "@/providers/serpapi";
import type { ProviderContext } from "@/providers/types";
import { classifyIdentity, classifyPageText, detectGenericDirectory } from "@/providers/verifier";
import type { SongProfile } from "@/schemas/song-profile";
import { dedupeCandidates, type Candidate } from "./dedup";
import { followUpQueries, planPlaylistQueries } from "./query-planner";

export type Coverage = {
  queriesRun: number;
  sourcesChecked: number;
  duplicates: number;
  candidates: number;
  verifiedOpen: number;
  manualChecks: number;
  contactOnly: number;
  closedRoutes: number;
  inaccessible: number;
  researchQueue: number;
  actionable: number;
  gaps: string[];
};

export async function runPlaylistEngine(opts: {
  userId: string;
  jobId: string;
  songId: string;
  profile: SongProfile;
  regions: string[];
  exclusions: string[];
  freeOnly: boolean;
  maxQueries: number;
  maxCandidates: number;
  maxFetches: number;
  paths: Array<"submission" | "playlist" | "curator">;
  abortSignal: AbortSignal;
}) {
  const search = new SerpApiSearchProvider();
  const pages = new SafePageFetcher();
  const ctxBase = async (): Promise<ProviderContext> => ({
    userId: opts.userId,
    jobId: opts.jobId,
    remainingBudgetUsd: await remainingBudget(opts.jobId),
    abortSignal: opts.abortSignal,
    permissions: { allowApify: false, allowSpotifyApi: false, allowSocialFetch: false },
  });

  const coverage: Coverage = {
    queriesRun: 0,
    sourcesChecked: 0,
    duplicates: 0,
    candidates: 0,
    verifiedOpen: 0,
    manualChecks: 0,
    contactOnly: 0,
    closedRoutes: 0,
    inaccessible: 0,
    researchQueue: 0,
    actionable: 0,
    gaps: [],
  };

  const queries = planPlaylistQueries({
    profile: opts.profile,
    regions: opts.regions,
    exclusions: opts.exclusions,
    maxQueries: opts.maxQueries,
    paths: opts.paths,
  });
  await addJobEvent(opts.jobId, "Planned playlist queries", { count: queries.length, paths: opts.paths });

  const rawCandidates: Candidate[] = [];
  let fetches = 0;

  for (const planned of queries) {
    if (opts.abortSignal.aborted || (await isCancelled(opts.jobId))) throw new Error("Job cancelled");
    if (rawCandidates.length >= opts.maxCandidates) break;
    try {
      const hits = await search.search(planned.query, await ctxBase(), { gl: planned.gl });
      coverage.queriesRun += 1;
      await addJobEvent(opts.jobId, "Search completed", { path: planned.path, query: planned.query, hits: hits.length });
      for (const hit of hits) {
        coverage.sourcesChecked += 1;
        const evidenceId = await saveEvidence({
          userId: opts.userId,
          jobId: opts.jobId,
          songId: opts.songId,
          hit,
          query: planned.query,
          sourceType: planned.path,
        });
        let pageText = "";
        let pageLinks: string[] = [];
        const host = hostnameOf(hit.url);
        if (fetches < opts.maxFetches && host && !host.includes("spotify.com")) {
          const page = await pages.fetchPage(hit.url, await ctxBase());
          fetches += 1;
          if (page.blockedReason) {
            coverage.inaccessible += 1;
            coverage.gaps.push(`${hit.url}: ${page.blockedReason}`);
          } else {
            pageText = page.text;
            pageLinks = page.links;
          }
        }
        const deterministic = extractDeterministic(hit, pageText, pageLinks);
        let modeled: Candidate[] = [];
        try {
          modeled = await extractWithModel({
            userId: opts.userId,
            jobId: opts.jobId,
            hit,
            pageText: pageText || hit.snippet,
            abortSignal: opts.abortSignal,
          });
        } catch (err) {
          coverage.gaps.push(`extraction skipped for ${hit.url}: ${err instanceof Error ? err.message : "error"}`);
        }
        for (const candidate of [...deterministic, ...modeled]) {
          candidate.sourceUrls = [...new Set([...candidate.sourceUrls, hit.url])];
          (candidate as Candidate & { evidenceIds?: string[] }).evidenceIds = [evidenceId];
          rawCandidates.push(candidate);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "search failed";
      coverage.gaps.push(`query failed: ${planned.query} (${message})`);
      await addJobEvent(opts.jobId, "Search failed", { query: planned.query, error: message }, "warn");
      if (message.includes("budget")) break;
    }
  }

  const { unique, duplicates } = dedupeCandidates(rawCandidates);
  coverage.duplicates = duplicates;
  coverage.candidates = unique.length;

  const ranked = [];
  for (const candidate of unique.slice(0, opts.maxCandidates)) {
    if (opts.abortSignal.aborted || (await isCancelled(opts.jobId))) throw new Error("Job cancelled");
    const enriched = await enrichCandidate(candidate, {
      ...opts,
      pages,
      search,
      ctxBase,
      fetches: () => fetches,
      incFetch: () => {
        fetches += 1;
      },
    });
    ranked.push(enriched);
  }

  for (const lead of ranked) {
    await persistLead(opts, lead);
    if (lead.rank.actionable) coverage.actionable += 1;
    if (lead.rank.researchQueue) coverage.researchQueue += 1;
    if (lead.submissionStatus === "verified_open") coverage.verifiedOpen += 1;
    if (lead.submissionStatus === "manual_check_required") coverage.manualChecks += 1;
    if (lead.submissionStatus === "contact_only") coverage.contactOnly += 1;
    if (lead.submissionStatus === "closed") coverage.closedRoutes += 1;
  }

  await addJobEvent(opts.jobId, "Playlist engine finished", coverage);
  return coverage;
}

async function saveEvidence(opts: {
  userId: string;
  jobId: string;
  songId: string;
  hit: { title: string; url: string; snippet: string; date?: string | null };
  query: string;
  sourceType: string;
}) {
  const host = hostnameOf(opts.hit.url) ?? "";
  const restricted = host.includes("spotify.com") || host.includes("instagram.com") || host.includes("tiktok.com");
  const rows = await db()
    .insert(schema.evidence)
    .values({
      userId: opts.userId,
      jobId: opts.jobId,
      songId: opts.songId,
      sourceUrl: opts.hit.url,
      sourceType: opts.sourceType,
      accessScope: restricted ? "indexed_snippet_only" : "public_web",
      usageScope: restricted ? "pointer_no_ai_ingestion" : "research_extraction",
      provider: "serpapi",
      query: opts.query,
      title: opts.hit.title,
      snippet: opts.hit.snippet,
      excerpt: restricted ? opts.hit.snippet : opts.hit.snippet,
      restrictedPointer: restricted,
    })
    .returning({ id: schema.evidence.id });
  return rows[0].id;
}

async function enrichCandidate(
  candidate: Candidate,
  opts: {
    userId: string;
    jobId: string;
    songId: string;
    profile: SongProfile;
    exclusions: string[];
    freeOnly: boolean;
    maxFetches: number;
    pages: SafePageFetcher;
    search: SerpApiSearchProvider;
    abortSignal: AbortSignal;
    ctxBase: () => Promise<ProviderContext>;
    fetches: () => number;
    incFetch: () => void;
  },
) {
  const evidenceIds: string[] = [];
  let sourceText = candidate.description;
  let submissionStatus: SubmissionStatus = "unverified";
  let submissionTier: SubmissionTier = "E";
  let flags: string[] = [];
  let costType: "free" | "paid_review" | "unknown" = "unknown";
  let amount: number | null = null;
  let currency: string | null = null;
  const eligibilityNotes: string[] = [];

  const urlsToCheck = [candidate.submissionUrl, candidate.curatorWebsite, ...candidate.sourceUrls].filter(
    (u): u is string => Boolean(u),
  );

  for (const url of urlsToCheck.slice(0, 4)) {
    if (opts.fetches() >= opts.maxFetches) break;
    const page = await opts.pages.fetchPage(url, await opts.ctxBase());
    opts.incFetch();
    sourceText += `\n${page.text}`;
    if (page.links.length) {
      const hubLinks = page.links.filter((l) => {
        const host = hostnameOf(l);
        return host ? isLinkHub(host) || /submit|form|tally|typeform/.test(l) : false;
      });
      for (const hub of hubLinks.slice(0, 2)) {
        if (opts.fetches() >= opts.maxFetches) break;
        const hubPage = await opts.pages.fetchPage(hub, await opts.ctxBase());
        opts.incFetch();
        sourceText += `\n${hubPage.text}`;
        if (!candidate.submissionUrl && /submit|submission/.test(hubPage.text.toLowerCase())) {
          candidate.submissionUrl = hub;
        }
      }
    }
    const classified = classifyPageText(`${page.text} ${candidate.description}`, page.finalUrl, page);
    if (classified.status === "verified_open" || classified.status === "closed" || classified.status === "manual_check_required") {
      submissionStatus = classified.status;
      submissionTier = classified.tier;
      flags = [...new Set([...flags, ...classified.flags])];
      costType = classified.costType;
      amount = classified.amount;
      currency = classified.currency;
      eligibilityNotes.push(...classified.notes);
      if (!candidate.submissionUrl) candidate.submissionUrl = page.finalUrl;
      if (classified.status === "verified_open" || classified.status === "closed") break;
    }
  }

  if (submissionStatus === "unverified" && candidate.publicSubmissionEmail) {
    submissionStatus = "contact_only";
    submissionTier = "C";
  } else if (submissionStatus === "unverified" && (candidate.curatorInstagram || candidate.curatorTikTok)) {
    submissionStatus = "manual_check_required";
    submissionTier = "D";
  }

  if (detectGenericDirectory(sourceText, candidate.playlistName) || !candidate.playlistName) {
    submissionTier = "E";
    flags.push("generic_directory");
  }

  let identity = classifyIdentity({
    playlistName: candidate.playlistName,
    curatorName: candidate.curatorName,
    playlistUrl: candidate.playlistUrl,
    sourceText,
    sourceUrl: candidate.sourceUrls[0] ?? "",
    curatorWebsite: candidate.curatorWebsite,
  });

  if (identity !== "confirmed" && candidate.playlistName) {
    const extras = followUpQueries(candidate.playlistName, candidate.curatorName).slice(0, 3);
    for (const q of extras) {
      try {
        const hits = await opts.search.search(q, await opts.ctxBase());
        for (const hit of hits.slice(0, 3)) {
          sourceText += `\n${hit.title} ${hit.snippet}`;
          const id = await saveEvidence({
            userId: opts.userId,
            jobId: opts.jobId,
            songId: opts.songId,
            hit,
            query: q,
            sourceType: "enrichment",
          });
          evidenceIds.push(id);
        }
        identity = classifyIdentity({
          playlistName: candidate.playlistName,
          curatorName: candidate.curatorName,
          playlistUrl: candidate.playlistUrl,
          sourceText,
          sourceUrl: candidate.sourceUrls[0] ?? "",
          curatorWebsite: candidate.curatorWebsite,
        });
        if (identity === "confirmed") break;
      } catch {
        break;
      }
    }
  }

  if (!candidate.playlistUrl && !candidate.curatorName) {
    identity = identity === "confirmed" ? "plausible_unverified" : identity;
  }

  const rank = rankLead({
    playlistName: candidate.playlistName,
    description: sourceText.slice(0, 4000),
    statedGenres: candidate.statedGenres,
    statedMoods: candidate.statedMoods,
    eligibilityNotes,
    submissionTier,
    submissionStatus,
    identityStatus: identity,
    evidenceCount: candidate.sourceUrls.length + evidenceIds.length,
    independentSourceCount: new Set(candidate.sourceUrls).size,
    checkedAt: new Date(),
    flags,
    profile: {
      primaryGenres: opts.profile.primaryGenres,
      secondaryGenres: opts.profile.secondaryGenres,
      microgenres: opts.profile.microgenres,
      moods: opts.profile.moods,
      aesthetics: opts.profile.aesthetics,
      listeningContexts: opts.profile.listeningContexts,
      searchTerms: opts.profile.searchTerms,
      negativeFitTerms: opts.profile.negativeFitTerms,
      energyLabel: opts.profile.energy.label,
    },
    exclusions: opts.exclusions,
    freeOnly: opts.freeOnly,
    costType,
  });

  const bestActionUrl =
    submissionTier === "A" || submissionTier === "B"
      ? candidate.submissionUrl
      : submissionTier === "C"
        ? candidate.publicSubmissionEmail
          ? `mailto:${candidate.publicSubmissionEmail}`
          : candidate.submissionUrl
        : candidate.curatorInstagram
          ? `https://instagram.com/${candidate.curatorInstagram}`
          : candidate.playlistUrl;

  return {
    candidate,
    identityStatus: identity,
    submissionStatus,
    submissionTier,
    flags,
    costType,
    amount,
    currency,
    eligibilityNotes,
    rank,
    bestActionUrl: bestActionUrl ?? null,
    evidenceIds,
    matchReason: rank.reasons.join("; "),
  };
}

async function persistLead(
  opts: { userId: string; jobId: string; songId: string },
  lead: Awaited<ReturnType<typeof enrichCandidate>>,
) {
  let curatorId: string | null = null;
  if (lead.candidate.curatorName || lead.candidate.curatorWebsite) {
    const rows = await db()
      .insert(schema.curators)
      .values({
        userId: opts.userId,
        name: lead.candidate.curatorName,
        website: lead.candidate.curatorWebsite,
        instagram: lead.candidate.curatorInstagram,
        tiktok: lead.candidate.curatorTikTok,
        identityStatus: lead.identityStatus,
      })
      .returning({ id: schema.curators.id });
    curatorId = rows[0].id;
  }

  let playlistRowId: string | null = null;
  if (lead.candidate.playlistId) {
    const existing = await db()
      .select()
      .from(schema.playlists)
      .where(eq(schema.playlists.playlistId, lead.candidate.playlistId))
      .limit(1);
    if (existing[0] && existing[0].userId === opts.userId) {
      playlistRowId = existing[0].id;
    }
  }
  if (!playlistRowId) {
    const rows = await db()
      .insert(schema.playlists)
      .values({
        userId: opts.userId,
        platform: lead.candidate.platform,
        playlistName: lead.candidate.playlistName,
        playlistUrl: lead.candidate.playlistUrl,
        playlistId: lead.candidate.playlistId,
        curatorId,
        statedGenres: lead.candidate.statedGenres,
        statedMoods: lead.candidate.statedMoods,
      })
      .returning({ id: schema.playlists.id });
    playlistRowId = rows[0].id;
  }

  const inserted = await db()
    .insert(schema.playlistMatches)
    .values({
      userId: opts.userId,
      songId: opts.songId,
      jobId: opts.jobId,
      playlistId: playlistRowId,
      curatorId,
      platform: lead.candidate.platform,
      playlistName: lead.candidate.playlistName,
      playlistUrl: lead.candidate.playlistUrl,
      externalPlaylistId: lead.candidate.playlistId,
      curatorName: lead.candidate.curatorName,
      curatorWebsite: lead.candidate.curatorWebsite,
      curatorInstagram: lead.candidate.curatorInstagram,
      curatorTiktok: lead.candidate.curatorTikTok,
      publicSubmissionEmail: lead.candidate.publicSubmissionEmail,
      submissionUrl: lead.candidate.submissionUrl,
      bestActionUrl: lead.bestActionUrl,
      submissionTier: lead.submissionTier,
      submissionStatus: lead.submissionStatus,
      identityStatus: lead.identityStatus,
      costType: lead.costType,
      costAmount: lead.amount != null ? String(lead.amount) : null,
      costCurrency: lead.currency,
      statedGenres: lead.candidate.statedGenres,
      statedMoods: lead.candidate.statedMoods,
      eligibilityNotes: lead.eligibilityNotes,
      followerCount: null,
      followerCountAsOf: null,
      fitScore: lead.rank.fitScore,
      actionabilityScore: lead.rank.actionabilityScore,
      confidenceScore: lead.rank.confidenceScore,
      freshnessScore: lead.rank.freshnessScore,
      totalScore: lead.rank.totalScore,
      matchReason: lead.matchReason,
      flags: lead.flags,
      scoreReasons: lead.rank.reasons,
      actionable: lead.rank.actionable,
      researchQueue: lead.rank.researchQueue,
    })
    .returning({ id: schema.playlistMatches.id });

  const matchId = inserted[0].id;
  const sourceEvidence = await db()
    .select({ id: schema.evidence.id, sourceUrl: schema.evidence.sourceUrl })
    .from(schema.evidence)
    .where(eq(schema.evidence.songId, opts.songId));
  const linked = new Set(lead.evidenceIds);
  for (const row of sourceEvidence) {
    if (lead.candidate.sourceUrls.includes(row.sourceUrl)) linked.add(row.id);
  }
  for (const evidenceId of linked) {
    await db().insert(schema.matchEvidence).values({ matchId, evidenceId, claimType: "identity" }).onConflictDoNothing();
  }
}
