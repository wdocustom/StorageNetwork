import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { saveLeadPack } from "@/lib/server/lead-packs";

export const dynamic = "force-dynamic";

// POST /api/max-leads/pack — Grokbot's free sample of local leads for a tote
// rental business we'd like to bring on. Saves it and returns a private page
// (/rentals/for/<token>, 45 days) to send them: their leads, laid out, with a
// mockup of their booking site and links to see the platform. Same key as
// /api/max-leads/ingest. Body: the LeadPack shape in src/lib/lead-pack.ts
// (docs/max-leads-finder.md has an example). Nothing is sent to anyone.

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Send the pack as JSON." }, { status: 400 });
  }
  const r = await saveLeadPack(body);
  if (!r.ok) return NextResponse.json({ success: false, error: r.error }, { status: 400 });
  return NextResponse.json({ success: true, url: r.url });
}
