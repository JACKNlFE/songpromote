import { describe, expect, it } from "vitest";
import { classifyIdentity, classifyPageText, detectGenericDirectory } from "@/providers/verifier";
import type { FetchedPage } from "@/providers/types";

function page(text: string, extra: Partial<FetchedPage> = {}): FetchedPage {
  return {
    url: "https://curator.example/submit",
    finalUrl: "https://curator.example/submit",
    status: 200,
    text,
    links: [],
    blockedReason: null,
    restrictedPointer: false,
    ...extra,
  };
}

describe("verification fixtures", () => {
  it("marks a closed form as closed", () => {
    const result = classifyPageText("Playlist submissions closed. Not accepting submissions.", "https://curator.example/submit", page("closed"));
    expect(result.status).toBe("closed");
    expect(result.tier).toBe("E");
  });

  it("marks login-gated forms as manual check", () => {
    const result = classifyPageText("Please log in to continue", "https://daily.example/login", page("Please log in to continue"));
    expect(result.status).toBe("manual_check_required");
    expect(result.flags).toContain("login_gated");
  });

  it("does not treat HTTP success as verified open", () => {
    const result = classifyPageText("Welcome to our homepage", "https://curator.example", page("Welcome to our homepage"));
    expect(result.status).not.toBe("verified_open");
  });

  it("flags guaranteed stream offers", () => {
    const result = classifyPageText("Submit your music for guaranteed streams", "https://spam.example", page("Submit your music for guaranteed streams"));
    expect(result.flags).toContain("guaranteed_streams_or_placement");
  });

  it("rejects a generic directory with no playlist association", () => {
    expect(detectGenericDirectory("Browse playlists directory of all curators", null)).toBe(true);
  });

  it("does not confirm identity from a similar name alone", () => {
    const status = classifyIdentity({
      playlistName: "Night Drive",
      curatorName: "Alex",
      playlistUrl: null,
      sourceText: "A blog about night photography",
      sourceUrl: "https://example.com",
      curatorWebsite: null,
    });
    expect(status).not.toBe("confirmed");
  });
});
