import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { isBotAgent, isVisitorId, visitSource } from "@/lib/tote-visits";
import { isDemoSlug } from "@/lib/tote-business";

export const dynamic = "force-dynamic";

// POST /api/tote-visit — a visit to a booking site's home page (sent by
// VisitBeacon). One row per visitor per business per day: unique daily
// visitors, and where they came from. Best effort: always 204.

const ok = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
  try {
    if (isBotAgent(req.headers.get("user-agent"))) return ok();
    const body = (await req.json().catch(() => null)) as { slug?: unknown; visitorId?: unknown; referrer?: unknown; utm?: unknown; automated?: unknown } | null;
    const slug = typeof body?.slug === "string" ? body.slug.toLowerCase().slice(0, 63) : "";
    if (!slug || isDemoSlug(slug) || !isVisitorId(body?.visitorId) || body?.automated === true) return ok();
    const db = getServiceClient();
    const { data: biz } = await db.from("tote_businesses").select("id").eq("slug", slug).eq("status", "live").maybeSingle();
    if (!biz) return ok();
    const sameHost = req.headers.get("origin") ? new URL(req.headers.get("origin")!).hostname : null;
    const { source, host } = visitSource(typeof body?.referrer === "string" ? body.referrer.slice(0, 500) : null, typeof body?.utm === "string" ? body.utm.slice(0, 40) : null, sameHost);
    await db
      .from("tote_business_visits")
      .upsert(
        { business_id: biz.id, day: new Date().toISOString().slice(0, 10), visitor_id: body!.visitorId as string, source, referrer_host: host?.slice(0, 100) ?? null },
        { onConflict: "business_id,day,visitor_id", ignoreDuplicates: true }
      );
  } catch (err) {
    console.error("[tote-visit]", err);
  }
  return ok();
}
