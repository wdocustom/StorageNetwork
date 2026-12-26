import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { normalizeToteCode } from "@/lib/tote-codes";
import { MOVE_COOKIE, MOVE_COOKIE_MAX_AGE, hashMoveToken, isMoveToken } from "@/lib/server/tote-moves";

// /q/access?t=<token> — the private link from the packing list email.
// Puts the move on this device (cookie) and opens it.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t");
  // From a scan: back to the tote they were holding
  const code = normalizeToteCode(req.nextUrl.searchParams.get("c"));
  const back = new URL(code ? `/q/${code}` : "/q", req.url);
  if (!isMoveToken(token)) return NextResponse.redirect(back);
  const { data } = await getServiceClient().from("tote_moves").select("id").eq("access_token_hash", hashMoveToken(token)).maybeSingle();
  const res = NextResponse.redirect(back);
  if (data) {
    res.cookies.set(MOVE_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: MOVE_COOKIE_MAX_AGE,
    });
  }
  // Keep the token out of history and referrers.
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
