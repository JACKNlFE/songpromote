import { providerStatus } from "@/lib/env";

export async function GET() {
  return Response.json({ ok: true, providers: providerStatus() });
}
