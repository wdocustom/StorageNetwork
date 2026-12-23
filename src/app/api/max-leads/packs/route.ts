import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { listLeadPacks } from "@/lib/server/lead-packs";

export const dynamic = "force-dynamic";

// GET /api/max-leads/packs?since=<ISO date>&limit=50 — the lead packs sent so
// far (Gemini makes most first packs now, Grokbot the rest), so Grokbot can
// carry on from them: who opened theirs and tapped through (follow up first),
// who signed up (signed_up: their business slug; keep finding leads for them
// as a client), and the leads already found (don't send the same ones again).
// Same key as /api/max-leads/ingest.

export async function GET(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const since = req.nextUrl.searchParams.get("since");
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? 50) || 50;
  const packs = await listLeadPacks({ since, limit, withPack: true });
  return NextResponse.json({
    success: true,
    packs: packs.map(({ pack, ...p }) => ({
      ...p,
      already_found: (pack?.groups ?? []).flatMap((g) => g.leads.map((l) => ({ group: g.title, name: l.name, url: l.url, area: l.area }))),
    })),
  });
}
