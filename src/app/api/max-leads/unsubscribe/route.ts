import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// /api/max-leads/unsubscribe?t=<lead token>
// The "Don't email me again" link in a MAX Marketing email to a listing
// agent. GET shows a confirm button (link scanners can't trigger it); POST,
// or a mail app's one-click unsubscribe, adds the address to the
// do-not-email list, so no business on Storage Network emails it again.

function page(title: string, body: string, form = ""): NextResponse {
  return new NextResponse(
    `<!DOCTYPE html><html><head><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;font-family:sans-serif;color:#0f172a;">
<div style="text-align:center;max-width:420px;padding:40px;"><h1 style="margin:0 0 12px;font-size:22px;">${title}</h1><p style="color:#475569;">${body}</p>${form}</div></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html" } }
  );
}

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t");
  if (!t) return new NextResponse("Missing link", { status: 400 });
  return page(
    "Stop these emails?",
    "You won't get emails like this one again.",
    `<form method="POST" action="/api/max-leads/unsubscribe?t=${encodeURIComponent(t)}" style="margin-top:20px;"><button type="submit" style="background:#0f172a;color:#fff;border:0;padding:12px 24px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;">Don't email me again</button></form>`
  );
}

export async function POST(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t");
  if (!t || !/^[0-9a-f-]{36}$/i.test(t)) return new NextResponse("Missing link", { status: 400 });
  const db = getServiceClient();
  const { data: lead } = await db.from("max_leads").select("agent_email, business_id").eq("token", t).maybeSingle();
  const email = (lead?.agent_email as string | null)?.toLowerCase();
  if (email) {
    await db.from("email_suppressions").upsert({ email, reason: "unsubscribed", note: `MAX Marketing outreach (business ${lead!.business_id})` }, { onConflict: "email", ignoreDuplicates: true });
  }
  return page("Done", "You won't get these emails again.");
}
