export type Candidate = {
  platform: "spotify" | "apple_music" | "deezer" | "other";
  playlistName: string;
  playlistUrl: string | null;
  playlistId: string | null;
  curatorName: string | null;
  curatorWebsite: string | null;
  curatorInstagram: string | null;
  curatorTikTok: string | null;
  description: string;
  submissionUrl: string | null;
  publicSubmissionEmail: string | null;
  sourceUrls: string[];
  statedGenres: string[];
  statedMoods: string[];
};

function norm(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function candidateKey(c: Candidate) {
  if (c.playlistId) return `${c.platform}:${c.playlistId}`;
  return `name:${norm(c.playlistName)}|curator:${norm(c.curatorName)}`;
}

export function dedupeCandidates(candidates: Candidate[]) {
  const map = new Map<string, Candidate>();
  let duplicates = 0;
  for (const candidate of candidates) {
    if (!candidate.playlistName.trim()) continue;
    const key = candidateKey(candidate);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...candidate, sourceUrls: [...new Set(candidate.sourceUrls)] });
      continue;
    }
    duplicates += 1;
    existing.sourceUrls = [...new Set([...existing.sourceUrls, ...candidate.sourceUrls])];
    existing.statedGenres = [...new Set([...existing.statedGenres, ...candidate.statedGenres])];
    existing.statedMoods = [...new Set([...existing.statedMoods, ...candidate.statedMoods])];
    existing.description = existing.description.length >= candidate.description.length ? existing.description : candidate.description;
    existing.playlistUrl = existing.playlistUrl ?? candidate.playlistUrl;
    existing.playlistId = existing.playlistId ?? candidate.playlistId;
    existing.curatorName = existing.curatorName ?? candidate.curatorName;
    existing.curatorWebsite = existing.curatorWebsite ?? candidate.curatorWebsite;
    existing.curatorInstagram = existing.curatorInstagram ?? candidate.curatorInstagram;
    existing.curatorTikTok = existing.curatorTikTok ?? candidate.curatorTikTok;
    existing.submissionUrl = existing.submissionUrl ?? candidate.submissionUrl;
    existing.publicSubmissionEmail = existing.publicSubmissionEmail ?? candidate.publicSubmissionEmail;
  }
  return { unique: [...map.values()], duplicates };
}
