import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { ACCOUNT_ROLE_COLUMNS, isInstaller, isStructureBuilder } from "@/lib/account-home";
import { claimBuildInvite } from "@/lib/server/build-requests";

// GET /build/<token>/claim — an installer who already has an account takes a
// homeowner's invitation: signed out, sign in first and come back here;
// signed in as an installer, the design goes into their projects.
// Anyone else (a homeowner account) is sent to join as a shed and coop builder.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const back = (path: string) => NextResponse.redirect(new URL(path, req.url));
  const user = await getAuthenticatedUser();
  if (!user) return back(`/login?redirect=${encodeURIComponent(`/build/${token}/claim`)}`);
  const { data: p } = await getServiceClient().from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", user.id).maybeSingle();
  if (!p || !(isInstaller(p) || isStructureBuilder(p))) return back(`/pro/join?build=${token}`);
  await claimBuildInvite(token, user.id).catch((err) => console.error("[BuildInvite] claim failed:", err));
  return back(isStructureBuilder(p) ? "/dashboard?sent=1" : "/dashboard/designer?sent=1");
}
