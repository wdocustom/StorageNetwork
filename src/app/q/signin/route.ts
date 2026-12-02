import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { SESSION_COOKIE, SESSION_MAX_AGE, hashMoveToken, isMoveToken } from "@/lib/server/tote-moves";

// /q/signin?t=<token> — the emailed sign-in link. Works once, within an
// hour; then this device sees every move paid with that email for 90 days.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t");
  const db = getServiceClient();
  const fail = NextResponse.redirect(new URL("/q?signin=expired", req.url));
  if (!isMoveToken(token)) return fail;
  const now = new Date();
  const { data } = await db
    .from("tote_customer_sessions")
    .update({ used_at: now.toISOString(), expires_at: new Date(now.getTime() + SESSION_MAX_AGE * 1000).toISOString() })
    .eq("token_hash", hashMoveToken(token))
    .is("used_at", null)
    .gt("expires_at", now.toISOString())
    .select("email")
    .maybeSingle();
  if (!data) return fail;
  const res = NextResponse.redirect(new URL("/q", req.url));
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
