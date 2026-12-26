import { NextRequest, NextResponse } from "next/server";
import { checkText, PAY_RULE } from "@/lib/max-playbook";
import { getServiceClient } from "@/lib/supabase-server";
import { isDirectLink } from "@/lib/max-conversation";
import { saveConversation } from "@/lib/server/max-conversation";
import { finderAuthorized } from "@/lib/server/max-leads/auth";

export const dynamic = "force-dynamic";

// POST /api/max-leads/replied — the finder posted our reply from the
// Storage Network account. Body: { "replies": [ { "leadId": "...",
// "replyUrl": "https://...", "via": "business" | "dms", "channel": "comment" | "dm", "text": "..." } ] }
// (up to 100). channel: how you sent it; left out, we go by replyUrl. via: the comment pointed them to the business, or brought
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
  for (const r of raw as { leadId?: unknown; replyUrl?: unknown; via?: unknown; channel?: unknown; text?: unknown; blocked?: unknown; reason?: unknown }[]) {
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
    // The first message starts the conversation the business sees on the card
    const channel = r?.channel === "dm" || r?.channel === "comment" ? r.channel : isDirectLink(replyUrl) ? "dm" : "comment";
    if (text) await saveConversation(leadId, [{ from: "us", channel, text, at: now }]).catch(() => null);
    // Already posted, so it can't be stopped here: tell Grokbot to take it back
    if (text && checkText(text).includes("pay")) {
      console.warn("[max-leads/replied] payment offer posted", { leadId });
      results.push({ leadId, result: "marked", warning: `${PAY_RULE} Edit or delete that post now.` });
    } else results.push({ leadId, result: "marked" });
  }
  return NextResponse.json({ success: true, results });
}
