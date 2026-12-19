import { jsonError, requireUser } from "@/lib/auth";
import { providerStatus } from "@/lib/env";

export async function GET() {
  try {
    await requireUser();
    return Response.json({
      providers: providerStatus(),
      notes: [
        "Spotify API ingestion is disabled. Playlist identity uses independently published URLs only.",
        "Instagram and TikTok pages are not fetched; search snippets are treated as manual-check pointers.",
        "Apify stays off unless ENABLE_APIFY=true and the actor is allowlisted.",
      ],
    });
  } catch (err) {
    return jsonError(err);
  }
}
