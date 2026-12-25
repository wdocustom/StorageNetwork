"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { sendSeriesEmail, type SeriesStep } from "@/lib/emails/installerSeries";
import { SERIES_COLUMNS, seriesData, type SeriesProfile } from "@/lib/server/installer-series";

// ═══════════════════════════════════════════════════════════════════════════
// Installer series, days 2 to 7 (copy: src/lib/emails/installerSeries.ts).
//
// profiles.onboarding_step is the last one they had: 1 = welcome (sent at
// signup), 2 = page (day 2), 3 = post (day 4), 4 = quote (day 7). The rest
// comes from /api/cron/installer-tour and tote-rentals-addon-announcement.
//
// Called by /api/cron/onboarding-drip. One email per installer per run.
// ═══════════════════════════════════════════════════════════════════════════

const DAY_MS = 24 * 60 * 60 * 1000;
const NEXT: { from: number; day: number; email: SeriesStep }[] = [
  { from: 1, day: 2, email: "page" },
  { from: 2, day: 4, email: "post" },
  { from: 3, day: 7, email: "quote" },
];

interface DripResult {
  processed: number;
  sent: number;
  errors: string[];
}

export async function processOnboardingDrip(): Promise<DripResult> {
  const result: DripResult = { processed: 0, sent: 0, errors: [] };
  const db = getServiceClient();

  const { data, error } = await db
    .from("profiles")
    .select(`${SERIES_COLUMNS}, onboarding_step, created_at`)
    .lt("onboarding_step", 4)
    .or("is_suspended.is.null,is_suspended.eq.false")
    .or("weekly_digest_opted_out.is.null,weekly_digest_opted_out.eq.false")
    // Installers only: a tote rental owner without an installer page gets
    // the rental setup emails instead
    .or("slug.not.is.null,service_zip.not.is.null")
    .or("is_realtor.is.null,is_realtor.eq.false,is_pro.eq.true")
    .lte("created_at", new Date(Date.now() - NEXT[0].day * DAY_MS).toISOString())
    .not("email", "is", null)
    .limit(50);
  if (error) {
    console.error("[Onboarding Drip] Query error:", error.message);
    result.errors.push(error.message);
    return result;
  }

  for (const p of (data ?? []) as unknown as (SeriesProfile & { onboarding_step: number | null; created_at: string })[]) {
    result.processed++;
    const step = Math.max(1, p.onboarding_step ?? 0);
    const next = NEXT.find((n) => n.from === step);
    if (!next || Date.now() - Date.parse(p.created_at) < next.day * DAY_MS) continue;
    try {
      const sent = await sendSeriesEmail(next.email, p.email, await seriesData(db, p));
      // Not sent: leave the step alone, so tomorrow's run tries again
      if (!sent.success) throw new Error(sent.error ?? "send failed");
      const { error: stepError } = await db.from("profiles").update({ onboarding_step: step + 1 }).eq("id", p.id);
      if (stepError) throw new Error(`sent, but step not saved: ${stepError.message}`);
      result.sent++;
      console.log(`[Onboarding Drip] "${next.email}" sent to ${p.id}`);
    } catch (err) {
      const msg = `${p.id}: ${err instanceof Error ? err.message : String(err)}`;
      console.error("[Onboarding Drip]", msg);
      result.errors.push(msg);
    }
  }
  return result;
}
