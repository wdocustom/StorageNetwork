import { NextRequest, NextResponse } from "next/server";
import { slugForHost } from "@/lib/server/site-domains";

export const dynamic = "force-dynamic";

// GET /api/site-domain?host=www.example.com: which booking site a business's
// own domain opens. Only the worker entry (cloudflare/worker.ts) asks.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ slug: await slugForHost(req.nextUrl.searchParams.get("host") ?? "") });
  } catch (err) {
    console.error("[site-domain]", err);
    return NextResponse.json({ error: "Lookup failed" }, { status: 503 });
  }
}
