import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { addProspects, claimNext, listProspects, markProspect } from "@/lib/server/tote-prospects";
import { PROSPECT_EVENTS, TALK_RULES, type ProspectEvent, type ProspectStatus } from "@/lib/tote-prospects";

export const dynamic = "force-dynamic";

// Platform outreach: tote rental businesses we'd like to bring onto Storage
// Network (not MAX Marketing, which finds customers for businesses already
// on it). Same Grokbot key as its other calls.
//
// POST { prospects: [{ name, area, website?, instagram?, facebook?, profileUrl?, platform?, zip?, note?, details? }] }
//      Tell us about them before you DM them. We build each one's free lead
//      pack within the hour (skipped if they're already on Storage Network
//      or a business on Storage Network already serves their area).
// POST { updates: [{ id, event }] }  event: intro_sent, said_yes, link_sent,
//      checked_in, declined.
// GET  ?next=1 (only those with a DM to send now) &since= &limit= &status=
//      `rules`: how to talk to them (read every time).
//      Each has its pack link, what's been sent, and `next`: the DM to send.
//      &session=<name> with next=1: holds what comes back for that session
//      for 2 hours (until it reports), so another Grokbot session on the
//      same account doesn't message the same business.

const STATUSES: ProspectStatus[] = ["queued", "building", "ready", "skipped", "failed"];

export async function GET(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const since = sp.get("since");
  const status = sp.get("status") as ProspectStatus | null;
  try {
    let prospects = await listProspects({
      since: since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString() : null,
      limit: Number(sp.get("limit")) || 100,
      status: status && STATUSES.includes(status) ? status : null,
    });
    const session = (sp.get("session") ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    if (sp.get("next") === "1") prospects = session ? await claimNext(session, prospects) : prospects.filter((p) => p.next && !p.claimed);
    return NextResponse.json({ success: true, rules: TALK_RULES, prospects: prospects.map(({ asked, ...p }) => ({ ...p, askedOnSite: !!asked })) });
  } catch (err) {
    console.error("[max-leads/prospects] GET failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't load prospects." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: { prospects?: unknown; updates?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Send JSON." }, { status: 400 });
  }
  try {
    if (Array.isArray(body.updates)) {
      const results = [];
      for (const u of body.updates.slice(0, 100) as { id?: unknown; event?: unknown }[]) {
        const id = typeof u?.id === "string" ? u.id : "";
        const event = u?.event as ProspectEvent;
        if (!PROSPECT_EVENTS.includes(event)) {
          results.push({ id, result: "bad_input", reason: `event must be one of ${PROSPECT_EVENTS.join(", ")}.` });
          continue;
        }
        results.push({ id, result: (await markProspect(id, event)) ? "marked" : "not_found" });
      }
      return NextResponse.json({ success: true, results });
    }
    if (!Array.isArray(body.prospects) || body.prospects.length === 0) {
      return NextResponse.json({ success: false, error: "Send { prospects: [...] } or { updates: [...] }." }, { status: 400 });
    }
    const results = await addProspects(body.prospects);
    return NextResponse.json({ success: true, results });
  } catch (err) {
    console.error("[max-leads/prospects] POST failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't save." }, { status: 500 });
  }
}
