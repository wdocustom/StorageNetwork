import { NextRequest, NextResponse } from "next/server";
import { checkMessage, FLAG_REASON, PAY_RULE } from "@/lib/max-playbook";
import { getServiceClient } from "@/lib/supabase-server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";

export const dynamic = "force-dynamic";

// POST /api/max-leads/replied — the finder posted our reply from the
// Storage Network account. Body: { "replies": [ { "leadId": "...",
// "replyUrl": "https://...", "via": "business" | "dms", "text": "..." } ] }
// (up to 100). via: the comment pointed them to the business, or brought
// them to our DMs (the default). text: what we posted, shown to the business. Marks each lead contacted,
// so the business sees we reached out and we can count what it led to.
// Couldn't reach them (e.g. their DMs are closed): { "leadId": "...",
// "blocked": true, "reason": "..." }. The lead stays off the business's
// MAX leads. Same key as /api/max-leads/ingest.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Send JSON: { "replies": [{ "leadId": "...", "replyUrl": "..." }] }' }, { status: 400 });
  }
  const raw = (body as { replies?: unknown })?.replies;
  if (!Array.isArray(raw) || raw.length > 100) return NextResponse.json({ success: false, error: 'Send JSON: { "replies": [...] }, up to 100.' }, { status: 400 });

  const db = getServiceClient();
  const now = new Date().toISOString();
  const results: { leadId: string; result: "marked" | "blocked" | "not_found" | "bad_input"; warning?: string }[] = [];
  for (const r of raw as { leadId?: unknown; replyUrl?: unknown; via?: unknown; text?: unknown; blocked?: unknown; reason?: unknown; channel?: unknown }[]) {
    const via = r?.via === "business" ? "business" : "dms";
    const text = typeof r?.text === "string" && r.text.trim() ? r.text.trim().slice(0, 2000) : null;
    const leadId = typeof r?.leadId === "string" ? r.leadId : "";
    const replyUrl = typeof r?.replyUrl === "string" && /^https?:\/\//.test(r.replyUrl) ? r.replyUrl.slice(0, 500) : null;
    if (!UUID.test(leadId)) {
      results.push({ leadId, result: "bad_input" });
      continue;
    }
    const { data } = await db.from("max_leads").select("id, status").eq("id", leadId).maybeSingle();
    if (!data) {
      results.push({ leadId, result: "not_found" });
      continue;
    }
    if (r?.blocked === true) {
      const reason = typeof r.reason === "string" && r.reason.trim() ? r.reason.trim().slice(0, 500) : null;
      await db.from("max_leads").update({ outreach_blocked_at: now, outreach_blocked_reason: reason }).eq("id", leadId);
      results.push({ leadId, result: "blocked" });
      continue;
    }
    await db
      .from("max_leads")
      .update({ outreach_blocked_at: null, outreach_blocked_reason: null, replied_at: now, reply_url: replyUrl, reply_via: via, reply_text: text, ...(data.status === "new" ? { status: "contacted", status_at: now } : {}) })
      .eq("id", leadId);
    // Already posted, so it can't be stopped here: tell Grokbot to fix it.
    // A comment can't have links, prices or run long; nothing can offer payment.
    const flags = text ? checkMessage(text, r?.channel === "dm" ? "dm" : "comment") : [];
    if (flags.length) {
      console.warn("[max-leads/replied] posted against the rules", { leadId, flags });
      const fix = flags.includes("pay") || flags.includes("link") || flags.includes("price") ? "Delete that post and post a fixed one." : "Shorten it next time.";
      results.push({ leadId, result: "marked", warning: `${flags.map((f) => (f === "pay" ? PAY_RULE : FLAG_REASON[f])).join(" ")} ${fix}` });
    } else results.push({ leadId, result: "marked" });
  }
  return NextResponse.json({ success: true, results });
}
