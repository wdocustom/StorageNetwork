import { NextRequest, NextResponse } from "next/server";
import { countLeadPackClick } from "@/lib/server/lead-packs";

export const dynamic = "force-dynamic";

// A tap from a lead pack page to /rentals: counted, then on to the page
// (?to=plans: the plans; ?to=max: MAX with Marketing).
const TO: Record<string, string> = { plans: "/rentals?from=leads#plans", max: "/rentals?from=leads#max" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await countLeadPackClick(token).catch(() => {});
  const to = TO[req.nextUrl.searchParams.get("to") ?? ""] ?? "/rentals?from=leads";
  return NextResponse.redirect(new URL(to, req.nextUrl.origin), 303);
}
