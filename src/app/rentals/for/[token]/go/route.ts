import { NextRequest, NextResponse } from "next/server";
import { countLeadPackClick } from "@/lib/server/lead-packs";

export const dynamic = "force-dynamic";

// A plan picked on a lead pack page: counted, then on to signup with that
// plan and this pack filled in (?to=join&plan=own_brand|network|max), or to
// MAX for a business keeping its own website and booking (?to=outside).
// Anything else goes back to the pack's plans, so the pack is never dropped.
const PLANS = ["own_brand", "network", "max"];

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await countLeadPackClick(token).catch(() => {});
  const q = req.nextUrl.searchParams;
  const which = q.get("to");
  const plan = PLANS.includes(q.get("plan") ?? "") ? q.get("plan") : "own_brand";
  const pack = encodeURIComponent(token);
  const to = which === "join" ? `/rentals/join?pack=${pack}&plan=${plan}` : which === "outside" ? `/max?from=leads&pack=${pack}#start` : `/rentals/for/${pack}#plans`;
  return NextResponse.redirect(new URL(to, req.nextUrl.origin), 303);
}
