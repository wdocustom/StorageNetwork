import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { isSetupUnsubscribe } from "@/lib/server/storefront-preview";

export const dynamic = "force-dynamic";

// /api/unsubscribe-setup?b=<business id>&k=<signed key>
// The link in the setup emails (days 1, 3 and 7). GET shows a confirm button
// (link scanners can't trigger it); POST, or a mail app's one-click
// unsubscribe, stops them. Booking and account emails aren't affected.

function page(title: string, body: string, form = "", status = 200): NextResponse {
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"></head>
<body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;font-family:sans-serif;color:#0f172a;">
<div style="text-align:center;max-width:420px;padding:40px;"><h1 style="margin:0 0 12px;font-size:22px;">${title}</h1><p style="color:#475569;">${body}</p>${form}</div></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

function read(req: NextRequest): { b: string; k: string } | null {
  const b = req.nextUrl.searchParams.get("b") ?? "";
  const k = req.nextUrl.searchParams.get("k") ?? "";
  return /^[0-9a-f-]{36}$/i.test(b) && isSetupUnsubscribe(b, k) ? { b, k } : null;
}
const bad = () => page("That link didn't work", "Reply to the email and we'll take you off the list.", "", 400);

export async function GET(req: NextRequest) {
  const q = read(req);
  if (!q) return bad();
  return page(
    "Stop setup reminders?",
    "You'll still get emails about your account and bookings.",
    `<form method="POST" action="/api/unsubscribe-setup?b=${q.b}&amp;k=${encodeURIComponent(q.k)}" style="margin-top:20px;"><button type="submit" style="background:#0f172a;color:#fff;border:0;padding:12px 24px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;">Unsubscribe</button></form>`,
  );
}

export async function POST(req: NextRequest) {
  const q = read(req);
  if (!q) return bad();
  const { error } = await getServiceClient().from("tote_businesses").update({ setup_emails_off: true }).eq("id", q.b);
  if (error) return page("Something went wrong", "Please try again in a minute.", "", 500);
  return page("Done", "You won't get setup reminders again.");
}
