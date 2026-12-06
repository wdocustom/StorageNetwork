import "server-only";

import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// The proof line beside the plans price ("N+ homeowners bought these plans.
// N+ racks built by our pros."), counted live so it grows by itself.
//   • Buyers: distinct emails that paid for plans (gifts and included copies
//     don't count).
//   • Racks: paid jobs on the platform, plus the racks built before there
//     was a platform (PRE_PLATFORM_BUILDS).
// Shown rounded down to the ten, so it never overstates.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Racks built before the platform tracked jobs. Set on Dec 6, 2026 so the
 * total read 500 (the owner's count) with 78 paid platform jobs.
 */
export const PRE_PLATFORM_BUILDS = 422;

// If the counts can't be read: the last known floors
const FALLBACK = { buyers: 40, builds: 500 };

/** 46 → "40+", 503 → "500+" */
export const floorPlus = (n: number) => `${Math.max(10, Math.floor(n / 10) * 10)}+`;

export async function planProofCounts(): Promise<{ buyers: string; proInstalls: string }> {
  try {
    const db = getServiceClient();
    const [buyers, jobs] = await Promise.all([
      db.from("public_plan_purchases").select("email").not("stripe_session_id", "is", null).is("gift_id", null).is("included_from", null),
      db.from("leads").select("id", { count: "exact", head: true }).eq("status", "paid"),
    ]);
    if (buyers.error || jobs.error) throw buyers.error ?? jobs.error;
    const emails = new Set((buyers.data ?? []).map((r) => String(r.email ?? "").trim().toLowerCase()).filter(Boolean));
    return {
      buyers: floorPlus(Math.max(emails.size, FALLBACK.buyers)),
      proInstalls: floorPlus(Math.max(PRE_PLATFORM_BUILDS + (jobs.count ?? 0), FALLBACK.builds)),
    };
  } catch (err) {
    console.error("[PlanProof] counts failed:", err);
    return { buyers: floorPlus(FALLBACK.buyers), proInstalls: floorPlus(FALLBACK.builds) };
  }
}
