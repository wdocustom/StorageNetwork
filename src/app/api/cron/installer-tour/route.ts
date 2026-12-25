import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { sendSeriesEmail } from "@/lib/emails/installerSeries";
import { SERIES_COLUMNS, seriesData, type SeriesProfile } from "@/lib/server/installer-series";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// /api/cron/installer-tour — daily
//
// Days 10 and 14 of the installer series (src/lib/emails/installerSeries.ts;
// days 0 to 7 are onboarding-drip.ts). What they get depends on whether
// they've booked a job yet:
//   day 10 → "bigger" (has a job) or "prices"   (installer_tour_step 0 → 1)
//   day 14 → "repeat" (has a job) or "help"     (installer_tour_step 1 → 2)
// Day 18 is the last one, tote rentals (/api/cron/tote-rentals-addon-announcement).
//
// Installers only (storefront slug or service ZIP), not suspended, not
// unsubscribed, at most one network email a day (last_announcement_email_at).
// Installers who joined before the tour existed start at step 2 (migration 190).
// ═══════════════════════════════════════════════════════════════════════════

const DAY_MS = 24 * 60 * 60 * 1000;
const STEP_DAYS = [10, 14] as const;

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = getServiceClient();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const { data: installers, error } = await db
    .from("profiles")
    .select(`${SERIES_COLUMNS}, created_at, installer_tour_step`)
    .or("slug.not.is.null,service_zip.not.is.null")
    .or("is_suspended.is.null,is_suspended.eq.false")
    .or("weekly_digest_opted_out.is.null,weekly_digest_opted_out.eq.false")
    .or(`last_announcement_email_at.is.null,last_announcement_email_at.lt.${todayStart.toISOString()}`)
    .lt("installer_tour_step", 2)
    .lte("created_at", new Date(Date.now() - STEP_DAYS[0] * DAY_MS).toISOString())
    .not("email", "is", null)
    .limit(200);
  if (error || !installers) {
    console.error("[InstallerTour] query failed:", error?.message);
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 });
  }

  let sent = 0;
  const errors: string[] = [];
  for (const p of installers as unknown as (SeriesProfile & { created_at: string; installer_tour_step: number | null })[]) {
    const current = p.installer_tour_step ?? 0;
    const step = (current + 1) as 1 | 2;
    const days = (Date.now() - new Date(p.created_at).getTime()) / DAY_MS;
    if (days < STEP_DAYS[step - 1]) continue;

    const res = await seriesData(db, p)
      .then((d) => sendSeriesEmail(step === 1 ? (d.jobsBooked ? "bigger" : "prices") : d.jobsBooked ? "repeat" : "help", p.email, d))
      .catch((e: unknown) => ({ success: false, error: e instanceof Error ? e.message : String(e) }));
    if (res.success) {
      sent++;
      await db
        .from("profiles")
        .update({ installer_tour_step: step, last_announcement_email_at: new Date().toISOString() })
        .eq("id", p.id)
        .eq("installer_tour_step", current);
    } else {
      errors.push(`${p.id}: ${res.error ?? "unknown error"}`);
    }
    await new Promise((r) => setTimeout(r, 600));
  }

  const result = { success: true, candidates: installers.length, sent, errors: errors.length ? errors : undefined };
  console.log("[InstallerTour] done:", result);
  return NextResponse.json(result);
}

export async function GET(req: NextRequest) {
  return POST(req);
}
