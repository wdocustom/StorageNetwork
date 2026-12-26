import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { saveConversation } from "@/lib/server/max-conversation";

export const dynamic = "force-dynamic";

// POST /api/max-leads/conversation: the conversation with a lead, so the
// business can follow it on the lead's card. Same key as /ingest.
// { "leadId": "...", "messages": [{ "from": "us" | "them", "channel": "comment" | "dm", "text": "...", "at": "ISO time" }] }
// Send each message once it's sent or received (resending is fine: repeats
// are ignored). The business sees private replies from other businesses
// (movers, realtors…) right away, and from people moving once they agree to
// be handed off.

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: { leadId?: unknown; messages?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Send JSON." }, { status: 400 });
  }
  const leadId = typeof body.leadId === "string" ? body.leadId : "";
  if (!UUID.test(leadId) || !Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json({ success: false, error: 'Send { "leadId": "...", "messages": [{ "from": "us", "channel": "dm", "text": "...", "at": "..." }] }.' }, { status: 400 });
  }
  try {
    const r = await saveConversation(leadId, body.messages);
    if (!r) return NextResponse.json({ success: false, error: "No lead with that id." }, { status: 404 });
    return NextResponse.json({ success: true, ...r });
  } catch (err) {
    console.error("[max-leads/conversation] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't save the conversation." }, { status: 500 });
  }
}
