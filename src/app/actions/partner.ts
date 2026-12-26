"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { tieredMonthlyCents } from "@/lib/affiliate-cuts";
import { adminId } from "@/lib/server/admin-gate";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Partner Actions — Affiliate Dashboard Data
// ═══════════════════════════════════════════════════════════════════════════

const supabase = getServiceClient();

/** What partners earn a month per installer paying for Pro */
const PARTNER_TIERS = [
  { max_active: 50, amount_cents: 3500 },
  { max_active: null, amount_cents: 2500 },
];

export interface PartnerCommission {
  active_count: number;
  projected_monthly: number;
}

export interface ReferralRow {
  id: string;
  status: string;
  created_at: string;
  installer_name: string;
  installer_business: string | null;
  is_pro: boolean;
}

export interface PartnerDashboardData {
  success: boolean;
  partner?: {
    id: string;
    name: string;
    company: string;
    slug: string;
  };
  commission?: PartnerCommission;
  referrals?: ReferralRow[];
  totalReferrals?: number;
  error?: string;
}

/**
 * Fetch all data for the Partner Dashboard.
 * Requires the logged-in user to be a partner (is_partner=true, linked in partners table).
 */
export async function getPartnerDashboard(): Promise<PartnerDashboardData> {
  try {
    const userId = (await getAuthenticatedUser())?.id;
    if (!userId) return { success: false, error: "Please sign in again." };
    // 1. Verify is_partner flag
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_partner")
      .eq("id", userId)
      .single();

    if (!profile?.is_partner) {
      return { success: false, error: "Not authorized as a partner." };
    }

    // 2. Get partner record (linked by user_id)
    let { data: partner } = await supabase
      .from("partners")
      .select("id, name, company, slug")
      .eq("user_id", userId)
      .single();

    // Auto-link: if is_partner=true but no partner record is linked yet,
    // try to find an unlinked partner by matching the profile's email
    if (!partner) {
      const { data: authUser } = await supabase.auth.admin.getUserById(userId);
      const email = authUser?.user?.email;

      if (email) {
        const { data: unlinked } = await supabase
          .from("partners")
          .select("id, name, company, slug")
          .eq("email", email)
          .is("user_id", null)
          .single();

        if (unlinked) {
          // Auto-link this partner record to the logged-in user
          await supabase
            .from("partners")
            .update({ user_id: userId })
            .eq("id", unlinked.id);
          partner = unlinked;
          console.log(`✅ Auto-linked partner ${unlinked.id} to user ${userId}`);
        }
      }
    }

    // Still no partner? Try matching by name from profile
    if (!partner) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("first_name, last_name, business_name")
        .eq("id", userId)
        .single();

      if (prof) {
        const fullName = [prof.first_name, prof.last_name].filter(Boolean).join(" ");

        // Try exact name match on partner record, then company match
        const candidates = [fullName, prof.business_name].filter(Boolean) as string[];
        for (const matchName of candidates) {
          // Match against partner name
          const { data: byName } = await supabase
            .from("partners")
            .select("id, name, company, slug")
            .is("user_id", null)
            .ilike("name", matchName)
            .maybeSingle();

          if (byName) {
            await supabase.from("partners").update({ user_id: userId }).eq("id", byName.id);
            partner = byName;
            console.log(`✅ Auto-linked partner ${byName.id} to user ${userId} (name: ${matchName})`);
            break;
          }

          // Match against partner company
          const { data: byCompany } = await supabase
            .from("partners")
            .select("id, name, company, slug")
            .is("user_id", null)
            .ilike("company", matchName)
            .maybeSingle();

          if (byCompany) {
            await supabase.from("partners").update({ user_id: userId }).eq("id", byCompany.id);
            partner = byCompany;
            console.log(`✅ Auto-linked partner ${byCompany.id} to user ${userId} (company: ${matchName})`);
            break;
          }
        }
      }
    }

    if (!partner) {
      return {
        success: false,
        error: "Your partner record hasn't been linked yet. Please contact support.",
      };
    }

    // 3. Calculate commission via Postgres function
    const { data: commissionRows } = await supabase.rpc(
      "calculate_partner_commission",
      { p_partner_id: partner.id }
    );

    // The database counts them; the money is worked out like every tiered deal
    const active = Number(commissionRows?.[0]?.active_count ?? 0);
    const commission: PartnerCommission = { active_count: active, projected_monthly: tieredMonthlyCents(PARTNER_TIERS, active) / 100 };

    // 4. Get installer ledger (all referrals with profile details)
    const { data: rawReferrals } = await supabase
      .from("referrals")
      .select(
        "id, status, created_at, installer_id"
      )
      .eq("partner_id", partner.id)
      .order("created_at", { ascending: false });

    // Fetch installer profile data for each referral
    const referrals: ReferralRow[] = [];
    if (rawReferrals) {
      const installerIds = rawReferrals.map((r) => r.installer_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, first_name, last_name, business_name, is_pro")
        .in("id", installerIds);

      const profileMap = new Map(
        (profiles ?? []).map((p) => [p.id, p])
      );

      for (const ref of rawReferrals) {
        const p = profileMap.get(ref.installer_id);
        referrals.push({
          id: ref.id,
          status: ref.status,
          created_at: ref.created_at,
          installer_name: p
            ? [p.first_name, p.last_name].filter(Boolean).join(" ") || "Unknown"
            : "Unknown",
          installer_business: p?.business_name ?? null,
          is_pro: p?.is_pro === true,
        });
      }
    }

    return {
      success: true,
      partner,
      commission,
      referrals,
      totalReferrals: referrals.length,
    };
  } catch (err) {
    console.error("[Partner] Dashboard fetch failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load partner data.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Admin: Network Referral Bounties
// Shows all referral leads across the platform with bounty details
// ═══════════════════════════════════════════════════════════════════════════

export interface BountyLead {
  id: string;
  referring_installer_id: string;
  referring_name: string;
  referring_business: string | null;
  installer_id: string;
  installer_name: string;
  installer_business: string | null;
  customer_city: string | null;
  customer_state: string | null;
  bounty_status: string;
  bounty_amount: number | null;
  deposit_amount: number;
  deposit_paid: boolean;
  estimated_price: number | null;
  created_at: string;
}

export interface ReferrerSummary {
  installer_id: string;
  name: string;
  business: string | null;
  is_pro: boolean;
  total_referrals: number;
  paid_count: number;
  pending_count: number;
  total_earned: number;
  total_pending_value: number;
  leads: BountyLead[];
}

export async function getAdminReferralBounties(): Promise<{ success: boolean; referrers?: ReferrerSummary[]; totals?: { totalPaid: number; totalPending: number; totalReferrals: number }; error?: string }> {
  try {
    if (!(await adminId())) return { success: false, error: "Not authorized." };

    // Fetch all leads that have a referring installer
    const { data: leads, error } = await supabase
      .from("leads")
      .select(
        "id, referring_installer_id, installer_id, bounty_status, bounty_amount, deposit_amount, deposit_paid, estimated_price, address_city, address_state, created_at"
      )
      .not("referring_installer_id", "is", null)
      .order("created_at", { ascending: false });

    if (error) {
      return { success: false, error: error.message };
    }

    if (!leads || leads.length === 0) {
      return { success: true, referrers: [], totals: { totalPaid: 0, totalPending: 0, totalReferrals: 0 } };
    }

    // Gather all unique installer IDs (referrers + assigned)
    const allInstallerIds = new Set<string>();
    for (const lead of leads) {
      if (lead.referring_installer_id) allInstallerIds.add(lead.referring_installer_id);
      if (lead.installer_id) allInstallerIds.add(lead.installer_id);
    }

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, business_name, is_pro")
      .in("id", Array.from(allInstallerIds));

    const profileMap = new Map(
      (profiles ?? []).map((p) => [
        p.id,
        {
          name: [p.first_name, p.last_name].filter(Boolean).join(" ") || "Unknown",
          business: p.business_name as string | null,
          is_pro: p.is_pro ?? false,
        },
      ])
    );

    // Group leads by referring installer
    const referrerMap = new Map<string, ReferrerSummary>();

    for (const lead of leads) {
      const refId = lead.referring_installer_id!;
      const refProfile = profileMap.get(refId);
      const instProfile = profileMap.get(lead.installer_id);

      if (!referrerMap.has(refId)) {
        referrerMap.set(refId, {
          installer_id: refId,
          name: refProfile?.name || "Unknown",
          business: refProfile?.business || null,
          is_pro: refProfile?.is_pro ?? false,
          total_referrals: 0,
          paid_count: 0,
          pending_count: 0,
          total_earned: 0,
          total_pending_value: 0,
          leads: [],
        });
      }

      const summary = referrerMap.get(refId)!;
      summary.total_referrals++;

      if (lead.bounty_status === "paid") {
        summary.paid_count++;
        summary.total_earned += lead.bounty_amount || 0;
      } else if (lead.bounty_status === "pending") {
        summary.pending_count++;
        // Estimate pending bounty: 30% of deposit, min $15
        const est = Math.max(15, (lead.deposit_amount || 0) * 0.3);
        summary.total_pending_value += est;
      }

      summary.leads.push({
        id: lead.id,
        referring_installer_id: refId,
        referring_name: refProfile?.name || "Unknown",
        referring_business: refProfile?.business || null,
        installer_id: lead.installer_id,
        installer_name: instProfile?.name || "Unknown",
        installer_business: instProfile?.business || null,
        customer_city: lead.address_city,
        customer_state: lead.address_state,
        bounty_status: lead.bounty_status,
        bounty_amount: lead.bounty_amount,
        deposit_amount: lead.deposit_amount || 0,
        deposit_paid: lead.deposit_paid || false,
        estimated_price: lead.estimated_price,
        created_at: lead.created_at,
      });
    }

    const referrers = Array.from(referrerMap.values()).sort(
      (a, b) => b.total_referrals - a.total_referrals
    );

    const totalPaid = referrers.reduce((s, r) => s + r.total_earned, 0);
    const totalPending = referrers.reduce((s, r) => s + r.total_pending_value, 0);
    const totalReferrals = referrers.reduce((s, r) => s + r.total_referrals, 0);

    return {
      success: true,
      referrers,
      totals: { totalPaid, totalPending, totalReferrals },
    };
  } catch (err) {
    console.error("[Admin] Referral bounties fetch failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load bounties.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// toggleInstallerSuspension — Admin manually suspends / unsuspends an
// installer account.  Sets is_suspended + suspension_reason='manual'.
// On unsuspend, clears both fields.
// ═══════════════════════════════════════════════════════════════════════════
export async function toggleInstallerSuspension(
  installerId: string,
  suspend: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!(await adminId())) return { success: false, error: "Not authorized." };
    // Locking an admin would shut you out of this page
    const { data: target } = await supabase.from("profiles").select("is_admin").eq("id", installerId).maybeSingle();
    if (!target) return { success: false, error: "That account wasn't found." };
    if (suspend && target.is_admin) return { success: false, error: "Admin accounts can't be locked here." };

    const { error } = await supabase
      .from("profiles")
      .update({
        is_suspended: suspend,
        suspension_reason: suspend ? "manual" : null,
      })
      .eq("id", installerId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err) {
    console.error("[Admin] Suspension toggle failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to toggle suspension.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// addMarketingCredits — Admin top-up for an installer's AI Asset Forge
// credit balance. Accepts any positive integer; pairs with the per-job +10
// auto-grant from migration 101.
// ═══════════════════════════════════════════════════════════════════════════
export async function addMarketingCredits(
  installerId: string,
  amount: number
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  try {
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
      return { success: false, error: "Amount must be a positive integer." };
    }
    if (!(await adminId())) return { success: false, error: "Not authorized." };
    if (amount > 10000) {
      return { success: false, error: "Amount too large (max 10,000)." };
    }

    const { data: target } = await supabase
      .from("profiles")
      .select("marketing_credits")
      .eq("id", installerId)
      .single();

    if (!target) {
      return { success: false, error: "Installer not found." };
    }

    const newBalance = (target.marketing_credits ?? 0) + amount;
    const { error } = await supabase
      .from("profiles")
      .update({ marketing_credits: newBalance })
      .eq("id", installerId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, newBalance };
  } catch (err) {
    console.error("[Admin] addMarketingCredits failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to add credits.",
    };
  }
}
