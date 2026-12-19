import { z } from "zod";
import {
  extractEmails,
  extractPlaylistRefs,
  hostnameOf,
  isFormHost,
  looksLikeSubmissionEmail,
} from "@/lib/urls";
import { extractJson } from "./openai";
import type { Candidate } from "@/research/dedup";
import type { SearchHit } from "./types";

const extractedSchema = z.object({
  candidates: z.array(
    z.object({
      playlistName: z.string(),
      playlistUrl: z.string().nullable(),
      curatorName: z.string().nullable(),
      curatorWebsite: z.string().nullable(),
      description: z.string(),
      submissionUrl: z.string().nullable(),
      publicSubmissionEmail: z.string().nullable(),
      statedGenres: z.array(z.string()),
      statedMoods: z.array(z.string()),
    }),
  ),
});

const extractedJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["candidates"],
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "playlistName",
          "playlistUrl",
          "curatorName",
          "curatorWebsite",
          "description",
          "submissionUrl",
          "publicSubmissionEmail",
          "statedGenres",
          "statedMoods",
        ],
        properties: {
          playlistName: { type: "string" },
          playlistUrl: { type: ["string", "null"] },
          curatorName: { type: ["string", "null"] },
          curatorWebsite: { type: ["string", "null"] },
          description: { type: "string" },
          submissionUrl: { type: ["string", "null"] },
          publicSubmissionEmail: { type: ["string", "null"] },
          statedGenres: { type: "array", items: { type: "string" } },
          statedMoods: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

export function extractDeterministic(hit: SearchHit, pageText: string, pageLinks: string[]): Candidate[] {
  const blob = `${hit.title}\n${hit.snippet}\n${pageText}\n${hit.url}\n${pageLinks.join("\n")}`;
  const refs = extractPlaylistRefs(blob);
  const emails = extractEmails(blob).filter((e) => looksLikeSubmissionEmail(e, blob));
  const formLinks = [hit.url, ...pageLinks].filter((u) => {
    const host = hostnameOf(u);
    return host ? isFormHost(host) : false;
  });
  const submissionUrl =
    formLinks[0] ??
    ( /submit|submission|pitch/.test(`${hit.title} ${hit.snippet}`.toLowerCase()) ? hit.url : null);

  if (!refs.length) {
    const nameGuess = guessPlaylistName(hit.title, hit.snippet);
    if (!nameGuess) return [];
    return [
      {
        platform: "other",
        playlistName: nameGuess,
        playlistUrl: null,
        playlistId: null,
        curatorName: guessCurator(hit.title, hit.snippet, pageText),
        curatorWebsite: hostnameOf(hit.url)?.includes("spotify") ? null : hit.url,
        curatorInstagram: findSocial(blob, "instagram"),
        curatorTikTok: findSocial(blob, "tiktok"),
        description: `${hit.snippet} ${pageText}`.slice(0, 1200),
        submissionUrl,
        publicSubmissionEmail: emails[0] ?? null,
        sourceUrls: [hit.url],
        statedGenres: [],
        statedMoods: [],
      },
    ];
  }

  return refs.map((ref) => ({
    platform: ref.platform,
    playlistName: guessPlaylistName(hit.title, hit.snippet) ?? ref.playlistId ?? "Untitled playlist",
    playlistUrl: ref.playlistUrl,
    playlistId: ref.playlistId,
    curatorName: guessCurator(hit.title, hit.snippet, pageText),
    curatorWebsite: hostnameOf(hit.url) && !hostnameOf(hit.url)!.includes("spotify") ? originOf(hit.url) : null,
    curatorInstagram: findSocial(blob, "instagram"),
    curatorTikTok: findSocial(blob, "tiktok"),
    description: `${hit.snippet} ${pageText}`.slice(0, 1200),
    submissionUrl,
    publicSubmissionEmail: emails[0] ?? null,
    sourceUrls: [hit.url],
    statedGenres: [],
    statedMoods: [],
  }));
}

export async function extractWithModel(opts: {
  userId: string;
  jobId: string;
  hit: SearchHit;
  pageText: string;
  abortSignal: AbortSignal;
}) {
  if (!process.env.OPENAI_API_KEY) return [];
  const parsed = await extractJson({
    userId: opts.userId,
    jobId: opts.jobId,
    modelKind: "terra",
    schemaName: "playlist_candidates",
    jsonSchema: extractedJsonSchema as unknown as Record<string, unknown>,
    zodSchema: extractedSchema,
    instructions:
      "Extract playlist submission candidates from independently published search snippets and page text. Only include a candidate when a specific playlist is named or a playlist URL is present. Do not invent URLs, emails or curator handles. If a value is not in the source, use null.",
    input: JSON.stringify({
      title: opts.hit.title,
      url: opts.hit.url,
      snippet: opts.hit.snippet,
      pageText: opts.pageText.slice(0, 8000),
    }),
    abortSignal: opts.abortSignal,
    idempotencyKey: `extract:${opts.jobId}:${opts.hit.url}`,
  });

  return parsed.candidates
    .filter((c) => c.playlistName.trim())
    .map((c) => {
      const ref = c.playlistUrl ? extractPlaylistRefs(c.playlistUrl)[0] : extractPlaylistRefs(c.description)[0];
      return {
        platform: ref?.platform ?? "other",
        playlistName: c.playlistName,
        playlistUrl: ref?.playlistUrl ?? c.playlistUrl,
        playlistId: ref?.playlistId ?? null,
        curatorName: c.curatorName,
        curatorWebsite: c.curatorWebsite,
        curatorInstagram: findSocial(`${c.description} ${opts.pageText}`, "instagram"),
        curatorTikTok: findSocial(`${c.description} ${opts.pageText}`, "tiktok"),
        description: c.description,
        submissionUrl: c.submissionUrl,
        publicSubmissionEmail: c.publicSubmissionEmail,
        sourceUrls: [opts.hit.url],
        statedGenres: c.statedGenres,
        statedMoods: c.statedMoods,
      } satisfies Candidate;
    });
}

function guessPlaylistName(title: string, snippet: string) {
  const quoted = `${title} ${snippet}`.match(/[“"]([^”"]{3,80})[”"]/);
  if (quoted) return quoted[1];
  const playlist = title.match(/(.+?)\s+playlist/i);
  if (playlist) return playlist[1].replace(/[-|].*$/, "").trim();
  return null;
}

function guessCurator(title: string, snippet: string, pageText: string) {
  const hay = `${title} ${snippet} ${pageText.slice(0, 400)}`;
  const by = hay.match(/(?:curated by|curator[:\s]+|by)\s+([A-Z][\w .'-]{2,40})/);
  return by?.[1]?.trim() ?? null;
}

function findSocial(text: string, network: "instagram" | "tiktok") {
  const re =
    network === "instagram"
      ? /instagram\.com\/([A-Za-z0-9._]+)/i
      : /tiktok\.com\/@([A-Za-z0-9._]+)/i;
  const m = text.match(re);
  return m ? m[1] : null;
}

function originOf(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
