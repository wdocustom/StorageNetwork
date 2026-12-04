import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { sendToteRentalsAddonAnnouncementEmail } from "@/lib/emails/toteRentalsAddonTemplate";
import { getAppUrl } from "@/lib/url-helper";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// /api/cron/tote-rentals-addon-announcement
//
// One-time blast: tells every installer about tote rentals ($59/month
// installer rate, free to set up and preview, More → Tote rentals).
//
// Recipients: installers (storefront slug or service ZIP) with an email,
// not suspended, not unsubscribed (weekly_digest_opted_out, which the
// unsubscribe link sets), and without a tote rental business already.
// Each send stamps profiles.tote_rentals_addon_announcement_sent_at
// (migration 189), so re-running only reaches whoever hasn't had it.
//
// The launch blast went to every installer on Dec 4, 2026. Since then it
// runs daily and reaches new installers once they're 18 days in (after the
// day 0–7 onboarding emails and the day 10/14 network tour), skipping anyone emailed an announcement today.
// ═══════════════════════════════════════════════════════════════════════════

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = getServiceClient();
  const eighteenDaysAgo = new Date(Date.now() - 18 * 24 * 60 * 60 * 1000).toISOString();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const { data: installers, error } = await db
    .from("profiles")
    .select("id, email, first_name")
    .or("slug.not.is.null,service_zip.not.is.null")
    .or("is_suspended.is.null,is_suspended.eq.false")
    .or("weekly_digest_opted_out.is.null,weekly_digest_opted_out.eq.false")
    .is("tote_rentals_addon_announcement_sent_at", null)
    .lte("created_at", eighteenDaysAgo)
    .or(`last_announcement_email_at.is.null,last_announcement_email_at.lt.${todayStart.toISOString()}`)
    .not("email", "is", null)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error || !installers) {
    console.error("[ToteRentalsAddonBlast] query failed:", error?.message);
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 });
  }

  const { data: owners } = await db.from("tote_businesses").select("owner_id");
  const hasBusiness = new Set((owners ?? []).map((o) => o.owner_id as string));

  const appUrl = getAppUrl();
  let sent = 0;
  const errors: string[] = [];
  for (const p of installers) {
    if (hasBusiness.has(p.id as string)) continue;
    const res = await sendToteRentalsAddonAnnouncementEmail(p.email as string, {
      firstName: (p.first_name as string | null) ?? null,
      toteRentalsUrl: `${appUrl}/dashboard/tote-rentals`,
      unsubscribeUrl: `${appUrl}/api/unsubscribe-digest?id=${p.id}`,
    }).catch((e: unknown) => ({ success: false, error: e instanceof Error ? e.message : String(e) }));
    if (res.success) {
      sent++;
      await db
        .from("profiles")
        .update({ tote_rentals_addon_announcement_sent_at: new Date().toISOString(), last_announcement_email_at: new Date().toISOString() })
        .eq("id", p.id);
    } else {
      errors.push(`${p.id}: ${res.error ?? "unknown error"}`);
    }
    // Stay well under the email provider's per-second limit.
    await new Promise((r) => setTimeout(r, 600));
  }

  const result = { success: true, candidates: installers.length, sent, errors: errors.length ? errors : undefined };
  console.log("[ToteRentalsAddonBlast] done:", result);
  return NextResponse.json(result);
}

export async function GET(req: NextRequest) {
  return POST(req);
}
