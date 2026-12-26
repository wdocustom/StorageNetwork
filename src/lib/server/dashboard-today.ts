import "server-only";

import { getServiceClient } from "@/lib/supabase-server";
import { checkProTrial, type TrialStatus } from "@/lib/server/pro-trial";
import { computeSetupStatus, type SetupStatus } from "@/lib/server/setup-status";
import { loadOpenQuotes, type OpenQuote } from "@/lib/server/marketing";
import { jobMoney, type JobMoneyFields } from "@/lib/job-money";
import { computeBalanceDue, type BalanceFields } from "@/lib/lead-money";
import { computeDashboardNudge, type DashboardNudge } from "@/lib/server/dashboard-nudge";

// ═══════════════════════════════════════════════════════════════════════════
// Today — everything the dashboard home shows, loaded in one parallel pass
// on the server so the page arrives with real numbers (no spinner, no
// client-side query waterfall). The caller verifies userId.
// ═══════════════════════════════════════════════════════════════════════════

export interface TodayProfile {
  id: string;
  /** "usd" | "cad" — the installer's charge currency. */
  currency?: string | null;
  email: string;
  first_name: string | null;
  business_name: string | null;
  is_pro: boolean;
  is_admin: boolean | null;
  is_realtor: boolean | null;
  stripe_account_id: string | null;
  slug: string | null;
  city: string | null;
  state: string | null;
}

/** An active job (deposit paid, not finished) — the Today list sorts these. */
export interface TodayJob {
  id: string;
  customer_name: string | null;
  status: string;
  scheduled_at: string | null;
  balance_due: number | null;
}

export interface TodayData {
  profile: TodayProfile | null;
  trial: TrialStatus;
  setup: SetupStatus | null;
  nudge: DashboardNudge | null;
  revenue: number;
  jobsDone: number;
  jobs: TodayJob[];
  /** Sent, not booked yet, closest to booking first */
  quotes: OpenQuote[];
}

const PROFILE_COLUMNS =
  "id, email, first_name, business_name, is_pro, is_admin, is_realtor, stripe_account_id, slug, city, state, currency";

export async function loadToday(userId: string): Promise<TodayData> {
  const db = getServiceClient();

  const [profileRes, paidRes, activeRes, trial, setup, nudge, quotes] = await Promise.all([
    db.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
    db.from("leads").select("estimated_price, discount_amount, source").eq("installer_id", userId).in("status", ["paid", "completed"]),
    // Same "active job" set as the Jobs tab: deposit taken (or built without
    // one and still owed), not paid off.
    db
      .from("leads")
      .select("id, customer_name, status, scheduled_at, estimated_price, deposit_amount, deposit_paid, discount_amount, sales_tax_amount")
      .eq("installer_id", userId)
      .or("deposit_paid.eq.true,status.eq.payment_pending")
      .not("status", "in", '("paid","completed","cancelled","archived","pending_payment","expired")'),
    checkProTrial(userId),
    computeSetupStatus(userId).catch(() => null),
    computeDashboardNudge(userId).catch(() => null),
    loadOpenQuotes(userId).catch(() => []),
  ]);

  if (profileRes.error) console.error("[Today] profile:", profileRes.error.message);

  const paid = (paidRes.data ?? []) as JobMoneyFields[];
  const jobs = ((activeRes.data ?? []) as (Omit<TodayJob, "balance_due"> & BalanceFields)[]).map(
    ({ id, customer_name, status, scheduled_at, ...money }): TodayJob => ({
      id,
      customer_name,
      status,
      scheduled_at,
      balance_due: computeBalanceDue(money),
    }),
  );

  return {
    profile: (profileRes.data as TodayProfile | null) ?? null,
    trial,
    setup,
    nudge,
    revenue: Math.round(paid.reduce((sum, l) => sum + jobMoney(l, 0).sales, 0)),
    jobsDone: paid.length,
    jobs,
    quotes,
  };
}
