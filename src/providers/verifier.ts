import { hostnameOf, isFormHost, isLinkHub } from "@/lib/urls";
import type { FetchedPage } from "./types";
import type { IdentityStatus, SubmissionStatus, SubmissionTier } from "./ranker";

const CLOSED = [
  "submissions closed",
  "no longer accepting",
  "not accepting submissions",
  "submission closed",
  "currently closed",
  "form is closed",
  "no submissions",
  "do not submit",
  "don't submit",
  "no pitches",
  "no dms",
  "do not dm",
];
const OPEN = [
  "submit your music",
  "playlist submissions",
  "submit a track",
  "send your song",
  "now accepting",
  "submissions open",
  "pitch your music",
  "submit music",
];
const GUARANTEED = ["guaranteed streams", "guaranteed placement", "guaranteed playlist", "100% placement"];
const LOGIN = ["sign in", "log in", "login required", "create an account to continue"];

export type RouteVerification = {
  status: SubmissionStatus;
  tier: SubmissionTier;
  flags: string[];
  costType: "free" | "paid_review" | "unknown";
  amount: number | null;
  currency: string | null;
  notes: string[];
};

export function classifyPageText(text: string, url: string, page: FetchedPage | null): RouteVerification {
  const hay = text.toLowerCase();
  const flags: string[] = [];
  const notes: string[] = [];
  if (GUARANTEED.some((p) => hay.includes(p))) flags.push("guaranteed_streams_or_placement");
  if (CLOSED.some((p) => hay.includes(p))) {
    return {
      status: "closed",
      tier: "E",
      flags: [...flags, "no_submissions"],
      costType: "unknown",
      amount: null,
      currency: null,
      notes: ["Page states submissions are closed or pitches are not accepted."],
    };
  }

  let costType: RouteVerification["costType"] = "unknown";
  let amount: number | null = null;
  const fee = hay.match(/\$\s?(\d+(?:\.\d{1,2})?)/);
  if (/\bfree\b/.test(hay) && !fee) costType = "free";
  if (fee && /(review|submit|submission|credit)/.test(hay)) {
    costType = "paid_review";
    amount = Number(fee[1]);
    notes.push(`Possible review fee mentioned: $${fee[1]}`);
  }

  const host = hostnameOf(url) ?? "";
  if (!page || page.restrictedPointer || page.blockedReason) {
    return {
      status: "manual_check_required",
      tier: isFormHost(host) || isLinkHub(host) ? "B" : "D",
      flags,
      costType,
      amount,
      currency: amount ? "USD" : null,
      notes: [page?.blockedReason ?? "Page could not be retrieved; manual check required."],
    };
  }
  if (page.status && page.status >= 400) {
    return {
      status: "closed",
      tier: "E",
      flags: [...flags, "dead_link"],
      costType,
      amount,
      currency: amount ? "USD" : null,
      notes: [`HTTP ${page.status}`],
    };
  }
  if (LOGIN.some((p) => hay.includes(p)) && !OPEN.some((p) => hay.includes(p))) {
    return {
      status: "manual_check_required",
      tier: "B",
      flags: [...flags, "login_gated"],
      costType,
      amount,
      currency: amount ? "USD" : null,
      notes: ["Login or account wall prevented verification."],
    };
  }
  const affirms = OPEN.some((p) => hay.includes(p));
  if (affirms && (isFormHost(host) || /submit|submission|pitch/.test(hay))) {
    return {
      status: "verified_open",
      tier: isFormHost(host) ? "A" : "B",
      flags,
      costType: costType === "unknown" && /\bfree\b/.test(hay) ? "free" : costType,
      amount,
      currency: amount ? "USD" : null,
      notes: ["Retrieved page affirms current submission intent."],
    };
  }
  if (affirms) {
    return {
      status: "manual_check_required",
      tier: "B",
      flags,
      costType,
      amount,
      currency: amount ? "USD" : null,
      notes: ["Submission language found, but route needs a manual check."],
    };
  }
  return {
    status: "unverified",
    tier: "E",
    flags,
    costType,
    amount,
    currency: amount ? "USD" : null,
    notes: ["No affirmative submission evidence on the retrieved page."],
  };
}

export function classifyIdentity(opts: {
  playlistName: string;
  curatorName: string | null;
  playlistUrl: string | null;
  sourceText: string;
  sourceUrl: string;
  curatorWebsite: string | null;
}): IdentityStatus {
  const hay = opts.sourceText.toLowerCase();
  const name = opts.playlistName.toLowerCase();
  const curator = opts.curatorName?.toLowerCase() ?? "";
  const hasPlaylist = name.length > 2 && hay.includes(name);
  const hasCurator = curator.length > 2 && hay.includes(curator);
  const hasUrl = Boolean(opts.playlistUrl && hay.includes(opts.playlistUrl.toLowerCase()));
  if ((hasPlaylist && hasCurator) || (hasUrl && (hasCurator || Boolean(opts.curatorWebsite)))) {
    return "confirmed";
  }
  if (hasPlaylist || hasUrl) return "plausible_unverified";
  if (opts.curatorName && hay.includes("playlist") && !hasPlaylist) return "unknown";
  return "unknown";
}

export function detectGenericDirectory(text: string, playlistName: string | null) {
  const hay = text.toLowerCase();
  const directory = /(directory|browse playlists|all curators|submit to curators)/.test(hay);
  return directory && !playlistName;
}
