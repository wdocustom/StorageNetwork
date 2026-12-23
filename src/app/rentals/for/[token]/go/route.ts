import { NextRequest, NextResponse } from "next/server";
import { countLeadPackClick } from "@/lib/server/lead-packs";

export const dynamic = "force-dynamic";

// A tap from a lead pack page to /rentals: counted, then on to the page
// (?to=join: signup, with this pack filled in; ?to=plans: the plans; ?to=max: MAX with Marketing; ?to=outside: MAX
// for a business keeping its own website and booking, /max).
const TO: Record<string, string> = { plans: "/rentals?from=leads#plans", max: "/rentals?from=leads#max", outside: "/max?from=leads" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await countLeadPackClick(token).catch(() => {});
  const which = req.nextUrl.searchParams.get("to") ?? "";
  const to = which === "join" ? `/rentals/join?pack=${encodeURIComponent(token)}&plan=own_brand` : (TO[which] ?? "/rentals?from=leads");
  return NextResponse.redirect(new URL(to, req.nextUrl.origin), 303);
}
