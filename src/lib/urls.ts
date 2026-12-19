const SPOTIFY_PLAYLIST = /open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/i;
const APPLE_PLAYLIST = /music\.apple\.com\/[^/]+\/playlist\/[^/]+\/(pl\.[a-zA-Z0-9-]+)/i;
const DEEZER_PLAYLIST = /deezer\.com\/(?:[a-z]+\/)?playlist\/(\d+)/i;

export function canonicalizeUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function hostnameOf(raw: string): string | null {
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function parsePlaylistRef(raw: string): {
  platform: "spotify" | "apple_music" | "deezer" | "other";
  playlistId: string | null;
  playlistUrl: string;
} | null {
  const canonical = canonicalizeUrl(raw);
  if (!canonical) return null;
  const spotify = canonical.match(SPOTIFY_PLAYLIST);
  if (spotify) {
    return {
      platform: "spotify",
      playlistId: spotify[1],
      playlistUrl: `https://open.spotify.com/playlist/${spotify[1]}`,
    };
  }
  const apple = canonical.match(APPLE_PLAYLIST);
  if (apple) {
    return { platform: "apple_music", playlistId: apple[1], playlistUrl: canonical };
  }
  const deezer = canonical.match(DEEZER_PLAYLIST);
  if (deezer) {
    return { platform: "deezer", playlistId: deezer[1], playlistUrl: canonical };
  }
  return null;
}

export function extractPlaylistRefs(text: string) {
  const urls = text.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  const refs = [];
  for (const url of urls) {
    const parsed = parsePlaylistRef(url.replace(/[),.;]+$/, ""));
    if (parsed) refs.push(parsed);
  }
  return refs;
}

export function isSpotifyHost(host: string): boolean {
  return host === "open.spotify.com" || host.endsWith(".spotify.com") || host === "spotify.com";
}

export function isRestrictedSocialHost(host: string): boolean {
  return (
    host === "instagram.com" ||
    host.endsWith(".instagram.com") ||
    host === "tiktok.com" ||
    host.endsWith(".tiktok.com") ||
    host === "facebook.com" ||
    host.endsWith(".facebook.com")
  );
}

export function isFormHost(host: string): boolean {
  return (
    host.includes("docs.google.com") ||
    host === "forms.gle" ||
    host.includes("tally.so") ||
    host.includes("typeform.com") ||
    host.includes("jotform.com") ||
    host.includes("forms.office.com")
  );
}

export function isLinkHub(host: string): boolean {
  return (
    host.includes("linktr.ee") ||
    host.includes("beacons.ai") ||
    host.includes("lnk.bio") ||
    host.includes("carrd.co") ||
    host.includes("solo.to")
  );
}

export function extractEmails(text: string): string[] {
  const matches = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return [...new Set(matches.map((m) => m.toLowerCase()))].filter(
    (email) => !email.endsWith(".png") && !email.endsWith(".jpg") && !email.includes("example.com"),
  );
}

export function looksLikeSubmissionEmail(email: string, context: string): boolean {
  const local = email.split("@")[0] ?? "";
  const hay = `${local} ${context}`.toLowerCase();
  return /(submit|submission|demo|playlist|music|pitch|promo|a&r|anr)/.test(hay);
}
