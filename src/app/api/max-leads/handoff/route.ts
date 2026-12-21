import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { maxBusinesses } from "@/lib/server/max-leads/engine";
import { saveHandoffs } from "@/lib/server/max-handoffs";
import { parseHandoff, type Handoff } from "@/lib/max-handoffs";

export const dynamic = "force-dynamic";

// POST /api/max-leads/handoff — the finder hands over someone it has warmed
// up: ready to book, or planning a move and happy to be contacted.
//   { "handoffs": [ { "key": "...", "leadId" | "businessId" | "zip": ...,
//     "readiness": "ready" | "planning", "name", "email", "phone",
//     "source", "handle", "profileUrl", "conversationUrl",
//     "contactBy": "call" | "email" | "message", "toZip", "moveDate",
//     "homeSize", "totes", "worries": [...], "summary", "audience" } ] }
// Up to 50. Sending the same key again updates it; planning → ready tells
// the business again. Same key as /api/max-leads/ingest.

const MAX_PER_CALL = 50;

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Send JSON: { "handoffs": [...] }' }, { status: 400 });
  }
  const raw = (body as { handoffs?: unknown })?.handoffs;
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_PER_CALL) return NextResponse.json({ success: false, error: `Send JSON: { "handoffs": [...] }, 1 to ${MAX_PER_CALL}.` }, { status: 400 });

  const now = new Date();
  const parsed = raw.map((r) => parseHandoff(r, now));
  const good = parsed.flatMap((p) => (p.ok ? [p.handoff] : [])) as Handoff[];
  try {
    const saved = good.length ? await saveHandoffs(good, await maxBusinesses()) : [];
    let i = 0;
    const results = parsed.map((p, n) =>
      p.ok ? saved[i++] : { key: String((raw[n] as { key?: unknown })?.key ?? ""), result: "bad_input" as const, error: p.error },
    );
    return NextResponse.json({ success: true, results });
  } catch (err) {
    console.error("[max-leads/handoff] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't save those. Send them again later." }, { status: 500 });
  }
}
