import { NextRequest, NextResponse } from "next/server";
import { maxBusinesses, routePosts } from "@/lib/server/max-leads/engine";
import type { RawPost } from "@/lib/max-leads";

export const dynamic = "force-dynamic";

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/max-leads/ingest — moving posts found elsewhere (Facebook
// groups, Marketplace, Nextdoor) by an outside monitor, into the same queue
// as Reddit: scored, matched to a covering business, deduplicated by URL.
//
//   Authorization: Bearer $MAX_LEADS_INGEST_SECRET
//   { "posts": [{ "source": "facebook", "url": "...", "title": "...",
//       "body": "...", "author": "...", "postedAt": "2026-12-20T15:00:00Z",
//       "city": "Omaha", "state": "NE", "zip": "68105" }] }
//
// Up to 50 posts per call. ?dry=1 reports without saving. Each post comes
// back with what happened to it (routed, duplicate, outside_area, ...).
// ═══════════════════════════════════════════════════════════════════════════

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

function parsePost(v: unknown): RawPost | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const source = str(o.source, 20)?.toLowerCase().replace(/[^a-z0-9_]/g, "") || "webhook";
  const url = str(o.url, 500);
  const postedAt = str(o.postedAt, 40);
  if (!url || !postedAt || Number.isNaN(Date.parse(postedAt))) return null;
  const zip = str(o.zip, 10);
  return {
    source,
    url,
    id: str(o.id, 100),
    title: str(o.title, 300),
    body: str(o.body, 4000),
    author: str(o.author, 80),
    postedAt: new Date(postedAt).toISOString(),
    city: str(o.city, 60),
    state: str(o.state, 2)?.toUpperCase() ?? null,
    zip: zip && /^\d{5}$/.test(zip) ? zip : null,
  };
}

export async function POST(req: NextRequest) {
  const secret = process.env.MAX_LEADS_INGEST_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Send JSON: { posts: [...] }" }, { status: 400 });
  }
  const raw = Array.isArray((body as { posts?: unknown })?.posts) ? (body as { posts: unknown[] }).posts : [body];
  if (raw.length > 50) return NextResponse.json({ success: false, error: "Up to 50 posts per call." }, { status: 400 });
  const posts = raw.map(parsePost);
  const valid = posts.filter((p): p is RawPost => !!p);
  try {
    const businesses = await maxBusinesses();
    const outcomes = valid.length ? await routePosts(valid, businesses, { dryRun: req.nextUrl.searchParams.get("dry") === "1", now: new Date() }) : [];
    console.log(JSON.stringify({ tag: "max-leads", event: "ingest", received: raw.length, invalid: raw.length - valid.length, routed: outcomes.filter((o) => o.result === "routed").length }));
    return NextResponse.json({ success: true, invalid: raw.length - valid.length, results: outcomes });
  } catch (err) {
    console.error("[max-leads/ingest] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't process those posts." }, { status: 500 });
  }
}
