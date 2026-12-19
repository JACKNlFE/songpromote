import { describe, expect, it } from "vitest";
import { compareLeads, rankLead, type RankInput } from "@/providers/ranker";

const profile: RankInput["profile"] = {
  primaryGenres: ["dream pop"],
  secondaryGenres: ["synthpop"],
  microgenres: [],
  moods: [{ label: "nostalgic" }],
  aesthetics: ["late-night neon"],
  listeningContexts: ["night driving"],
  searchTerms: ["ethereal electronic pop"],
  negativeFitTerms: ["festival EDM"],
  energyLabel: "low-to-medium",
};

function base(overrides: Partial<RankInput> = {}): RankInput {
  return {
    playlistName: "Night Drive Dream Pop",
    description: "dream pop synthpop nostalgic night driving late-night neon ethereal electronic pop",
    statedGenres: ["dream pop"],
    statedMoods: ["nostalgic"],
    eligibilityNotes: ["open to dream pop"],
    submissionTier: "A",
    submissionStatus: "verified_open",
    identityStatus: "confirmed",
    evidenceCount: 3,
    independentSourceCount: 2,
    checkedAt: new Date(),
    flags: [],
    profile,
    exclusions: [],
    freeOnly: true,
    costType: "free",
    ...overrides,
  };
}

describe("playlist ranker", () => {
  it("does not promote a poor-fit lead just because it has a form", () => {
    const poor = rankLead(
      base({
        playlistName: "Festival EDM Bangers",
        description: "high energy festival EDM workout",
        statedGenres: ["edm"],
        statedMoods: ["party"],
        submissionTier: "A",
      }),
    );
    expect(poor.fitScore).toBeLessThan(60);
    expect(poor.actionable).toBe(false);
  });

  it("ranks a verified form above a similar social lead", () => {
    const form = rankLead(base({ submissionTier: "A" }));
    const social = rankLead(base({ submissionTier: "D", submissionStatus: "contact_only" }));
    expect(
      compareLeads(
        { ...form, submissionTier: "A" },
        { ...social, submissionTier: "D" },
        "tier",
      ),
    ).toBeLessThan(0);
  });

  it("excludes guaranteed placement offers", () => {
    const result = rankLead(base({ flags: ["guaranteed_streams_or_placement"] }));
    expect(result.actionable).toBe(false);
  });
});
