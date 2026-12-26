import { NextRequest, NextResponse } from "next/server";
import { verifyCommunityToken } from "@/lib/server/request-link";
import { getServiceClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// Turns off community reply emails and nothing else. GET only shows the
// button, because mail scanners open every link; POST does it (also the
// target of the one-click List-Unsubscribe header).

function page(title: string, body: string, status = 200) {
  return new NextResponse(
    `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex"><title>${title}</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#020617;color:#cbd5e1;font-size:16px;line-height:1.6}
  main{max-width:420px;margin:0 auto;padding:64px 20px}
  h1{color:#fff;font-size:26px;line-height:1.2;margin:0 0 12px}
  p{margin:0 0 20px}
  button{width:100%;min-height:52px;border:0;border-radius:12px;background:#facc15;color:#030712;font:inherit;font-weight:800;cursor:pointer}
  a{color:#facc15}
</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

const SETTINGS = `<a href="/dashboard/profile?view=notifications">Settings</a>`;
const bad = () => page("This link doesn't work", `<p>You can turn community emails off in ${SETTINGS}, under Notifications.</p>`, 400);

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!verifyCommunityToken(token)) return bad();
  return page(
    "Turn off community emails?",
    `<p>You won't get an email when someone replies to you. You'll still get emails about your jobs and payments.</p>
<form method="POST" action="/api/unsubscribe-community?token=${encodeURIComponent(token!)}"><button type="submit">Turn off community emails</button></form>`,
  );
}

export async function POST(req: NextRequest) {
  const id = verifyCommunityToken(req.nextUrl.searchParams.get("token"));
  if (!id) return bad();
  const { error } = await getServiceClient().from("profiles").update({ community_emails: false }).eq("id", id);
  if (error) {
    console.error("[Community] unsubscribe:", error.message);
    return page("That didn't save", "<p>Go back and try again in a minute.</p>", 500);
  }
  return page("Community emails are off", `<p>You can turn them back on in ${SETTINGS}, under Notifications.</p>`);
}
