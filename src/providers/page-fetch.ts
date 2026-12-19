import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertPublicHttpUrl } from "@/lib/ssrf";
import { canonicalizeUrl, hostnameOf, isRestrictedSocialHost, isSpotifyHost } from "@/lib/urls";
import type { AuthorizedPageProvider, FetchedPage, ProviderContext } from "./types";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 12_000;
const UA = "SongpromoteResearch/0.1 (+https://github.com/JACKNlFE/songpromote; research crawler)";

function htmlToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20_000);
}

function extractLinks(html: string, base: string) {
  const links = new Set<string>();
  const re = /href\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    try {
      const abs = new URL(match[1], base).toString();
      const canon = canonicalizeUrl(abs);
      if (canon) links.add(canon);
    } catch {
      // ignore
    }
  }
  return [...links].slice(0, 80);
}

async function robotsAllowed(url: URL): Promise<boolean> {
  try {
    const robotsUrl = `${url.protocol}//${url.host}/robots.txt`;
    await assertPublicHttpUrl(robotsUrl);
    const res = await fetch(robotsUrl, {
      headers: { "user-agent": UA },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return true;
    const body = await res.text();
    const lines = body.split(/\r?\n/).map((l) => l.trim());
    let applies = false;
    const disallows: string[] = [];
    for (const line of lines) {
      if (/^user-agent:\s*\*/i.test(line) || /^user-agent:\s*songpromote/i.test(line)) applies = true;
      else if (/^user-agent:/i.test(line)) applies = false;
      else if (applies && /^disallow:/i.test(line)) {
        const path = line.split(":").slice(1).join(":").trim();
        if (path) disallows.push(path);
      }
    }
    return !disallows.some((rule) => url.pathname.startsWith(rule));
  } catch {
    return true;
  }
}

async function fetchWithRedirects(start: string, signal: AbortSignal): Promise<{ finalUrl: string; status: number; body: string; contentType: string }> {
  let current = start;
  for (let i = 0; i < 5; i++) {
    const url = await assertPublicHttpUrl(current);
    const allowed = await robotsAllowed(url);
    if (!allowed) throw new Error("robots.txt disallows this path");
    const res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1" },
      signal,
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("Redirect missing location");
      current = new URL(loc, url).toString();
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("Page exceeded size limit");
    return {
      finalUrl: url.toString(),
      status: res.status,
      body: buf.toString("utf8"),
      contentType: res.headers.get("content-type") ?? "",
    };
  }
  throw new Error("Too many redirects");
}

export class SafePageFetcher implements AuthorizedPageProvider {
  async fetchPage(rawUrl: string, ctx: ProviderContext): Promise<FetchedPage> {
    const canonical = canonicalizeUrl(rawUrl);
    if (!canonical) {
      return { url: rawUrl, finalUrl: rawUrl, status: null, text: "", links: [], blockedReason: "invalid_url", restrictedPointer: false };
    }
    const host = hostnameOf(canonical) ?? "";
    if (isSpotifyHost(host)) {
      return {
        url: canonical,
        finalUrl: canonical,
        status: null,
        text: "",
        links: [],
        blockedReason: "spotify_content_not_fetched",
        restrictedPointer: true,
      };
    }
    if (isRestrictedSocialHost(host)) {
      return {
        url: canonical,
        finalUrl: canonical,
        status: null,
        text: "",
        links: [],
        blockedReason: "social_profile_manual_check",
        restrictedPointer: true,
      };
    }

    const cached = await db().select().from(schema.urlCache).where(eq(schema.urlCache.canonicalUrl, canonical)).limit(1);
    if (cached[0] && Date.now() - cached[0].fetchedAt.getTime() < 6 * 60 * 60 * 1000) {
      return {
        url: canonical,
        finalUrl: cached[0].finalUrl ?? canonical,
        status: cached[0].statusCode,
        text: cached[0].textExcerpt ?? "",
        links: [],
        blockedReason: cached[0].blockedReason,
        restrictedPointer: false,
      };
    }

    try {
      const timeout = AbortSignal.any([ctx.abortSignal, AbortSignal.timeout(TIMEOUT_MS)]);
      const result = await fetchWithRedirects(canonical, timeout);
      const text = htmlToText(result.body);
      const links = extractLinks(result.body, result.finalUrl);
      await db()
        .insert(schema.urlCache)
        .values({
          canonicalUrl: canonical,
          statusCode: result.status,
          finalUrl: result.finalUrl,
          contentType: result.contentType,
          textExcerpt: text,
          blockedReason: result.status >= 400 ? `http_${result.status}` : null,
        })
        .onConflictDoUpdate({
          target: schema.urlCache.canonicalUrl,
          set: {
            statusCode: result.status,
            finalUrl: result.finalUrl,
            contentType: result.contentType,
            textExcerpt: text,
            blockedReason: result.status >= 400 ? `http_${result.status}` : null,
            fetchedAt: new Date(),
          },
        });
      return {
        url: canonical,
        finalUrl: result.finalUrl,
        status: result.status,
        text,
        links,
        blockedReason: result.status >= 400 ? `http_${result.status}` : null,
        restrictedPointer: false,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : "fetch_failed";
      await db()
        .insert(schema.urlCache)
        .values({
          canonicalUrl: canonical,
          blockedReason: reason,
        })
        .onConflictDoUpdate({
          target: schema.urlCache.canonicalUrl,
          set: { blockedReason: reason, fetchedAt: new Date() },
        });
      return {
        url: canonical,
        finalUrl: canonical,
        status: null,
        text: "",
        links: [],
        blockedReason: reason,
        restrictedPointer: false,
      };
    }
  }
}
