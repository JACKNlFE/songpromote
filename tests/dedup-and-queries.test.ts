import { describe, expect, it } from "vitest";
import { dedupeCandidates, type Candidate } from "@/research/dedup";
import { planPlaylistQueries } from "@/research/query-planner";
import type { SongProfile } from "@/schemas/song-profile";

const profile: SongProfile = {
  primaryGenres: ["dream pop"],
  secondaryGenres: ["synthpop"],
  microgenres: ["ethereal pop"],
  moods: [{ label: "nostalgic", intensity: 0.8, reason: "pads" }],
  energy: { label: "low-to-medium", confidence: "medium" },
  vocals: ["airy"],
  production: ["synths"],
  aesthetics: ["late-night neon"],
  listeningContexts: ["night driving"],
  culturalAssociations: [],
  similarArtists: [],
  sections: [],
  searchTerms: ["ethereal electronic pop"],
  negativeFitTerms: ["festival EDM"],
  uncertainties: [],
};

function candidate(partial: Partial<Candidate>): Candidate {
  return {
    platform: "spotify",
    playlistName: "Night Drive",
    playlistUrl: "https://open.spotify.com/playlist/abc",
    playlistId: "abc",
    curatorName: "Lane",
    curatorWebsite: null,
    curatorInstagram: null,
    curatorTikTok: null,
    description: "dream pop",
    submissionUrl: null,
    publicSubmissionEmail: null,
    sourceUrls: ["https://example.com/a"],
    statedGenres: [],
    statedMoods: [],
    ...partial,
  };
}

describe("dedup and query planning", () => {
  it("collapses duplicate playlist IDs and keeps distinct playlists", () => {
    const { unique, duplicates } = dedupeCandidates([
      candidate({ sourceUrls: ["https://a.example"] }),
      candidate({ sourceUrls: ["https://b.example"] }),
      candidate({ playlistId: "xyz", playlistName: "After Hours", playlistUrl: "https://open.spotify.com/playlist/xyz" }),
    ]);
    expect(duplicates).toBe(1);
    expect(unique).toHaveLength(2);
  });

  it("allocates at least half of queries to submission-first", () => {
    const queries = planPlaylistQueries({ profile, regions: ["US"], exclusions: [], maxQueries: 20 });
    const submission = queries.filter((q) => q.path === "submission").length;
    expect(submission).toBeGreaterThanOrEqual(10);
    expect(queries.length).toBeLessThanOrEqual(20);
  });
});
