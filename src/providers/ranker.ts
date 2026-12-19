export type SubmissionTier = "A" | "B" | "C" | "D" | "E";
export type SubmissionStatus = "verified_open" | "manual_check_required" | "contact_only" | "closed" | "unverified";
export type IdentityStatus = "confirmed" | "plausible_unverified" | "conflicting" | "unknown";

export type RankInput = {
  playlistName: string;
  description: string;
  statedGenres: string[];
  statedMoods: string[];
  eligibilityNotes: string[];
  submissionTier: SubmissionTier;
  submissionStatus: SubmissionStatus;
  identityStatus: IdentityStatus;
  evidenceCount: number;
  independentSourceCount: number;
  checkedAt: Date;
  publishedAt?: Date | null;
  flags: string[];
  profile: {
    primaryGenres: string[];
    secondaryGenres: string[];
    microgenres: string[];
    moods: { label: string }[];
    aesthetics: string[];
    listeningContexts: string[];
    searchTerms: string[];
    negativeFitTerms: string[];
    energyLabel: string;
  };
  exclusions: string[];
  freeOnly: boolean;
  costType: "free" | "paid_review" | "unknown";
};

export type RankResult = {
  fitScore: number;
  actionabilityScore: number;
  confidenceScore: number;
  freshnessScore: number;
  totalScore: number;
  reasons: string[];
  actionable: boolean;
  researchQueue: boolean;
};

const TIER_SCORE: Record<SubmissionTier, number> = { A: 100, B: 85, C: 65, D: 40, E: 0 };

function tokens(values: string[]) {
  return values
    .flatMap((v) => v.toLowerCase().split(/[^a-z0-9+]+/))
    .filter((t) => t.length > 2);
}

function overlap(a: string[], b: string[]) {
  const A = new Set(tokens(a));
  const B = tokens(b);
  if (!A.size || !B.length) return 0;
  const hits = B.filter((t) => A.has(t)).length;
  return Math.min(1, hits / Math.max(3, Math.min(A.size, 8)));
}

export function scoreFit(input: RankInput) {
  const hay = [
    input.playlistName,
    input.description,
    ...input.statedGenres,
    ...input.statedMoods,
    ...input.eligibilityNotes,
  ];
  const genre = overlap(hay, [
    ...input.profile.primaryGenres,
    ...input.profile.secondaryGenres,
    ...input.profile.microgenres,
    ...input.profile.searchTerms,
  ]);
  const emotion = overlap(hay, [
    ...input.profile.moods.map((m) => m.label),
    input.profile.energyLabel,
    ...input.profile.aesthetics,
  ]);
  const scene = overlap(hay, [...input.profile.listeningContexts, ...input.profile.aesthetics]);
  const eligibilityText = input.eligibilityNotes.join(" ").toLowerCase();
  let eligibility = 0.5;
  if (eligibilityText) eligibility = 0.8;
  const excluded = [...input.profile.negativeFitTerms, ...input.exclusions].some((term) =>
    hay.join(" ").toLowerCase().includes(term.toLowerCase()),
  );
  if (excluded) eligibility = 0;

  const genreScore = Math.round(genre * 100);
  const emotionScore = Math.round(emotion * 100);
  const sceneScore = Math.round(scene * 100);
  const eligibilityScore = Math.round(eligibility * 100);
  const fit = Math.round(genreScore * 0.4 + emotionScore * 0.3 + sceneScore * 0.2 + eligibilityScore * 0.1);
  return {
    fit,
    reasons: [
      `genre/microgenre ${genreScore}`,
      `emotion/energy/production ${emotionScore}`,
      `scene/use context ${sceneScore}`,
      `stated eligibility ${eligibilityScore}`,
    ],
    excluded,
  };
}

export function rankLead(input: RankInput): RankResult {
  const fit = scoreFit(input);
  const actionability = TIER_SCORE[input.submissionTier];
  let confidence = 20;
  if (input.evidenceCount >= 1) confidence += 20;
  if (input.evidenceCount >= 3) confidence += 15;
  if (input.independentSourceCount >= 2) confidence += 20;
  if (input.identityStatus === "confirmed") confidence += 15;
  if (input.statedGenres.length || input.statedMoods.length) confidence += 10;
  if (input.submissionStatus === "verified_open") confidence += 10;
  confidence = Math.min(100, confidence);

  const ageDays = (Date.now() - (input.publishedAt ?? input.checkedAt).getTime()) / 86_400_000;
  const freshness = ageDays <= 14 ? 100 : ageDays <= 60 ? 70 : ageDays <= 180 ? 40 : 20;

  const total = Math.round(fit.fit * 0.5 + actionability * 0.3 + confidence * 0.15 + freshness * 0.05);

  const guaranteed = input.flags.includes("guaranteed_streams_or_placement");
  const closed = input.submissionStatus === "closed" || input.flags.includes("no_submissions");
  const paidBlocked = input.freeOnly && input.costType === "paid_review";
  const identityOk = input.identityStatus === "confirmed";
  const routeOk =
    input.submissionStatus === "verified_open" ||
    input.submissionStatus === "manual_check_required" ||
    input.submissionStatus === "contact_only";

  const actionable =
    fit.fit >= 60 &&
    identityOk &&
    routeOk &&
    !closed &&
    !guaranteed &&
    !paidBlocked &&
    input.submissionTier !== "E";

  const researchQueue = !actionable && input.submissionTier !== "E" && !guaranteed;

  return {
    fitScore: fit.fit,
    actionabilityScore: actionability,
    confidenceScore: confidence,
    freshnessScore: freshness,
    totalScore: total,
    reasons: [
      ...fit.reasons,
      `actionability tier ${input.submissionTier}=${actionability}`,
      `confidence ${confidence}`,
      `freshness ${freshness}`,
      "Score is a prioritization heuristic, not a probability of acceptance.",
    ],
    actionable,
    researchQueue,
  };
}

export function compareLeads(
  a: { submissionTier: SubmissionTier; totalScore: number; fitScore: number },
  b: { submissionTier: SubmissionTier; totalScore: number; fitScore: number },
  sort: "tier" | "fit" = "tier",
) {
  if (sort === "fit") return b.fitScore - a.fitScore || b.totalScore - a.totalScore;
  const order = { A: 0, B: 1, C: 2, D: 3, E: 4 };
  return order[a.submissionTier] - order[b.submissionTier] || b.totalScore - a.totalScore;
}
