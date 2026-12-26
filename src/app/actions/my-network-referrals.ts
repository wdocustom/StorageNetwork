"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";

export interface ReferralItem {
  id: string;
  bounty_status: string;
  bounty_amount: number | null;
  deposit_amount: number | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  estimated_price: number | null;
  created_at: string;
  deposit_paid: boolean;
  /** The installer who received the job */
  installer_id: string | null;
  installer_profile: { business_name: string | null; city: string | null; state: string | null } | null;
}

/** Jobs the signed-in installer sent to others, newest first. Null when signed out. */
export async function getMyNetworkReferrals(): Promise<ReferralItem[] | null> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return null;
  const db = getServiceClient();
  const { data } = await db
    .from("leads")
    .select("id, bounty_status, bounty_amount, deposit_amount, address_city, address_state, address_zip, estimated_price, created_at, deposit_paid, installer_id")
    .eq("referring_installer_id", user.id)
    .order("created_at", { ascending: false });
  const ids = [...new Set((data ?? []).map((r) => r.installer_id).filter(Boolean))] as string[];
  const { data: installers } = ids.length ? await db.from("profiles").select("id, business_name, city, state").in("id", ids) : { data: [] };
  const byId = new Map((installers ?? []).map((p) => [p.id, { business_name: p.business_name, city: p.city, state: p.state }]));
  return (data ?? []).map((r) => ({ ...r, installer_profile: r.installer_id ? (byId.get(r.installer_id) ?? null) : null })) as ReferralItem[];
}
