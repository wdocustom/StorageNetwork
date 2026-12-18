import { NextRequest, NextResponse } from "next/server";
import { unsubscribeLead } from "@/lib/server/moving-guide-leads";

// One-click opt-out from the "we'll tell you when totes deliver here" email
// (GET from the link, POST from mail clients' unsubscribe button).

async function handle(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  await unsubscribeLead(token).catch(() => false);
  if (req.method === "POST") return new NextResponse(null, { status: 204 });
  return new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribed</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#0E1A2B"><h1>You're off the list</h1><p>We won't email you about tote deliveries in your area.</p><p><a href="/tote-rentals">Find moving totes near you</a></p>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export const GET = handle;
export const POST = handle;
