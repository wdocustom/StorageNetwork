import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { ingestFinds, maxBusinesses } from "@/lib/server/max-leads/engine";
import { MAX_LEAD_KINDS, type MaxLeadKind, type RawFind } from "@/lib/max-leads";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/max-leads/ingest — finds from our outside finder: realtors'
// public "Just listed" posts and people asking for moving help, from
// Instagram, Facebook, TikTok, Reddit and the public web. Each is checked,
// matched to the business that delivers there, and added to its Sales with
// outreach drafted. Format: docs/max-leads-finder.md.
//
//   Authorization: Bearer $MAX_LEADS_INGEST_SECRET  (or X-API-Key)
//   { "posts": [ { "kind": "listing_agent" | "moving_post" | "audience", ... } ] }
// Each added moving post or audience find comes back with "reply" (post it
// from the Storage Network account), "link" (already in the reply) and
// "leadId" (send it to /api/max-leads/replied once posted).
//
// Up to 100 per call. ?dry=1 checks without saving. Each post comes back
// with what happened to it (added, duplicate, outside_area, ...).
// ═══════════════════════════════════════════════════════════════════════════

const MAX_PER_CALL = 100;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

function parseFind(v: unknown): RawFind | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const kind = (MAX_LEAD_KINDS as readonly string[]).includes(o.kind as string) ? (o.kind as MaxLeadKind) : null;
  const url = str(o.url, 500);
  const postedAt = str(o.postedAt, 40);
  if (!kind || !url || !postedAt || Number.isNaN(Date.parse(postedAt))) return null;
  const zip = str(o.zip, 10)?.slice(0, 5) ?? null;
  return {
    kind,
    source: str(o.source, 20)?.toLowerCase().replace(/[^a-z0-9_]/g, "") || "web",
    url,
    postedAt: new Date(postedAt).toISOString(),
    city: str(o.city, 60),
    state: str(o.state, 2)?.toUpperCase() ?? null,
    zip: zip && /^\d{5}$/.test(zip) ? zip : null,
    title: str(o.title, 300),
    body: str(o.body, 4000),
    author: str(o.author, 80),
    agentName: str(o.agentName, 80),
    brokerage: str(o.brokerage, 80),
    profileUrl: str(o.profileUrl, 500),
    email: str(o.email, 120),
    phone: str(o.phone, 30),
    address: str(o.address, 200),
    audience: str(o.audience, 40),
    approach: str(o.approach, 10),
    orgName: str(o.orgName, 120),
  };
}

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Send JSON: { "posts": [...] }' }, { status: 400 });
  }
  const raw = (body as { posts?: unknown })?.posts;
  if (!Array.isArray(raw)) return NextResponse.json({ success: false, error: 'Send JSON: { "posts": [...] }' }, { status: 400 });
  if (raw.length > MAX_PER_CALL) return NextResponse.json({ success: false, error: `Up to ${MAX_PER_CALL} posts per call.` }, { status: 400 });

  const parsed = raw.map(parseFind);
  const finds = parsed.filter((p): p is RawFind => !!p);
  try {
    const results = finds.length ? await ingestFinds(finds, await maxBusinesses(), { dryRun: req.nextUrl.searchParams.get("dry") === "1", now: new Date() }) : [];
    const invalid = raw
      .map((r, i) => (parsed[i] ? null : { url: String((r as { url?: unknown })?.url ?? ""), kind: null, result: "bad_input", reason: "needs kind, url and postedAt" }))
      .filter(Boolean);
    const summary: Record<string, number> = {};
    for (const r of [...results, ...invalid]) summary[r!.result] = (summary[r!.result] ?? 0) + 1;
    return NextResponse.json({ success: true, received: raw.length, summary, results: [...results, ...invalid] });
  } catch (err) {
    console.error("[max-leads/ingest] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't process those posts. Send them again later." }, { status: 500 });
  }
}
