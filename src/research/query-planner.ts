import type { SongProfile } from "@/schemas/song-profile";

export type PlannedQuery = {
  path: "submission" | "playlist" | "curator";
  query: string;
  gl?: string;
};

function uniq(values: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const key = v.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(v.trim());
  }
  return out;
}

export function planPlaylistQueries(opts: {
  profile: SongProfile;
  regions: string[];
  exclusions: string[];
  maxQueries: number;
  paths?: Array<"submission" | "playlist" | "curator">;
}): PlannedQuery[] {
  const genres = uniq([
    ...opts.profile.primaryGenres,
    ...opts.profile.microgenres,
    ...opts.profile.secondaryGenres,
    ...opts.profile.searchTerms,
  ]).slice(0, 6);
  const moods = uniq(opts.profile.moods.map((m) => m.label)).slice(0, 3);
  const contexts = uniq(opts.profile.listeningContexts).slice(0, 3);
  const aesthetics = uniq(opts.profile.aesthetics).slice(0, 2);
  const region = opts.regions[0];
  const regionMod = region ? ` ${region}` : "";
  const paths = opts.paths ?? ["submission", "playlist", "curator"];

  const submission: PlannedQuery[] = [];
  for (const genre of genres) {
    submission.push({ path: "submission", query: `"${genre}" "playlist submissions"${regionMod}` });
    submission.push({ path: "submission", query: `"${genre}" "submit your music" playlist` });
    submission.push({ path: "submission", query: `site:play.soundplate.com ${genre}` });
  }
  for (const mood of moods) {
    submission.push({ path: "submission", query: `"${mood}" "submit music" playlist` });
  }
  for (const context of contexts) {
    submission.push({ path: "submission", query: `"${context}" "playlist curator" submit` });
  }
  submission.push({ path: "submission", query: `"${genres[0] ?? "indie"}" "submissions open" playlist` });
  submission.push({ path: "submission", query: `"${genres[0] ?? "indie"}" (typeform OR tally OR "google form") playlist submit` });

  const playlist: PlannedQuery[] = [];
  for (const genre of genres.slice(0, 4)) {
    playlist.push({ path: "playlist", query: `${genre} ${moods[0] ?? ""} playlist`.trim() });
    playlist.push({ path: "playlist", query: `"${genre}" playlist "submit"` });
  }
  for (const aesthetic of aesthetics) {
    playlist.push({ path: "playlist", query: `"${aesthetic}" playlist submit` });
  }

  const curator: PlannedQuery[] = [];
  for (const genre of genres.slice(0, 3)) {
    curator.push({ path: "curator", query: `site:instagram.com "playlist curator" "${genre}"` });
    curator.push({ path: "curator", query: `site:tiktok.com "submit music" "${genre}"` });
    curator.push({ path: "curator", query: `"${genre}" "playlist curator" "link in bio" submission` });
  }
  curator.push({ path: "curator", query: `"${genres[0] ?? "indie"}" curator "playlist submissions contact"` });

  const enabled = {
    submission: paths.includes("submission") ? submission : [],
    playlist: paths.includes("playlist") ? playlist : [],
    curator: paths.includes("curator") ? curator : [],
  };

  const max = Math.max(1, opts.maxQueries);
  const submissionTarget = Math.ceil(max * 0.5);
  const playlistTarget = Math.ceil(max * 0.25);
  const curatorTarget = max - submissionTarget - playlistTarget;

  const picked = [
    ...uniqQueries(enabled.submission).slice(0, submissionTarget),
    ...uniqQueries(enabled.playlist).slice(0, Math.max(playlistTarget, 0)),
    ...uniqQueries(enabled.curator).slice(0, Math.max(curatorTarget, 0)),
  ];

  const exclusionNote = opts.exclusions.length ? ` -${opts.exclusions[0]}` : "";
  return picked.slice(0, max).map((q) => ({
    ...q,
    query: `${q.query}${exclusionNote}`.trim(),
    gl: regionToGl(region),
  }));
}

function uniqQueries(queries: PlannedQuery[]) {
  const seen = new Set<string>();
  return queries.filter((q) => {
    const key = q.query.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function regionToGl(region?: string) {
  if (!region) return undefined;
  const map: Record<string, string> = {
    us: "us",
    usa: "us",
    uk: "uk",
    "united kingdom": "uk",
    canada: "ca",
    australia: "au",
    germany: "de",
    france: "fr",
  };
  return map[region.toLowerCase()];
}

export function followUpQueries(playlistName: string, curatorName: string | null) {
  const who = curatorName || playlistName;
  return [
    `"${playlistName}" "${who}" music submissions`,
    `"${who}" playlist submissions contact`,
    `"${who}" "submit" playlist`,
  ];
}
