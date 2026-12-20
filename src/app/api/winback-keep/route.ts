import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// /api/winback-keep?id=<installer_id>
//
// The "Keep my emails coming" link in the win-back emails. Same pattern as
// /api/unsubscribe-digest: GET shows a confirm button (so link prefetchers
// and mail scanners can't trigger it), POST does the work.
//
// Keeping resets the win-back sequence (the installer counts as active from
// now) and, if their emails were already paused by the sequence, turns the
// weekly digest back on.

function page(title: string, body: string, form?: string): string {
  return `<!DOCTYPE html>
<html>
<head><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0f172a;font-family:sans-serif;color:#e2e8f0;">
  <div style="text-align:center;max-width:420px;padding:40px;">
    <h1 style="color:#facc15;margin:0 0 16px;">${title}</h1>
    <p style="color:#cbd5e1;">${body}</p>
    ${form ?? ""}
  </div>
</body>
</html>`;
}

const html = (s: string) =>
  new NextResponse(s, { status: 200, headers: { "Content-Type": "text/html" } });

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return new NextResponse("Missing installer ID", { status: 400 });
  return html(
    page(
      "Keep your emails coming?",
      "You'll keep getting the weekly email with your page views and customer requests.",
      `<form method="POST" action="/api/winback-keep?id=${encodeURIComponent(id)}" style="margin-top:24px;">
      <button type="submit" style="background:#facc15;color:#1e293b;border:0;padding:12px 28px;border-radius:10px;font-weight:800;font-size:14px;cursor:pointer;">Keep my emails coming</button>
    </form>`,
    ),
  );
}

export async function POST(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return new NextResponse("Missing installer ID", { status: 400 });

  const supabase = getServiceClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("winback_paused_at")
    .eq("id", id)
    .maybeSingle();
  if (!profile) return new NextResponse("Installer not found", { status: 404 });

  const update: Record<string, unknown> = {
    winback_kept_at: new Date().toISOString(),
    winback_sent_at: null,
    winback_final_sent_at: null,
    winback_paused_at: null,
  };
  if (profile.winback_paused_at) update.weekly_digest_opted_out = false;

  await supabase.from("profiles").update(update).eq("id", id);

  return html(
    page(
      "You're all set",
      "We'll keep sending your weekly email. Sign in anytime to see who reached out.",
      `<a href="/dashboard" style="display:inline-block;margin-top:24px;background:#facc15;color:#1e293b;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:800;font-size:14px;">Open my dashboard</a>`,
    ),
  );
}
