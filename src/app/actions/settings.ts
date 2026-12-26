"use server";

// Settings the installer changes about booking money: delivery, the deposit
// and sales tax. Always the signed-in installer's own row.

import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import { invalidateInstallerCacheForUser } from "@/lib/cache";
import { roundMoney } from "@/utils/mathHelpers";
import { checkDelivery, checkDeposit, type DeliveryInput, type DepositInput } from "@/lib/settings-rules";

type Saved = { ok: true } | { ok: false; error: string };

async function save(values: Record<string, unknown>): Promise<Saved> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { data, error } = await getServiceClient().from("profiles").update(values).eq("id", user.id).select("slug, ref_slug").maybeSingle();
  if (error || !data) {
    console.error("[Settings] save failed:", error?.message ?? "no profile");
    return { ok: false, error: "That didn't save. Please try again." };
  }
  // Booking pages keep a copy of the installer
  await invalidateInstallerCacheForUser(user.id, data.slug, data.ref_slug);
  return { ok: true };
}

export async function saveDelivery(input: DeliveryInput): Promise<Saved> {
  const error = checkDelivery(input);
  if (error) return { ok: false, error };
  let from = 0;
  const tiers = input.tiers.map((t) => {
    const tier = { max_miles: Math.round(t.max_miles), fee: roundMoney(t.fee), enabled: t.enabled !== false, label: `${from}-${Math.round(t.max_miles)} mi` };
    from = tier.max_miles;
    return tier;
  });
  return save({
    delivery_fee_config: { enabled: input.enabled === true, tiers },
    indoor_delivery_fee_config: { enabled: input.indoor.enabled === true, fee: roundMoney(input.indoor.fee) },
  });
}

export async function saveDeposit(input: DepositInput): Promise<Saved> {
  const error = checkDeposit(input);
  if (error) return { ok: false, error };
  // 15% is the platform default, stored as nothing
  const standard = input.type === "percentage" && input.value === 15;
  return save({ deposit_config: standard ? null : { type: input.type, value: roundMoney(input.value) } });
}

export async function saveSalesTax(on: boolean): Promise<Saved> {
  return save({ sales_tax_enabled: on === true });
}

export async function saveCommunityEmails(on: boolean): Promise<Saved> {
  return save({ community_emails: on === true });
}

/** Hides the installer from customers. Their data is kept. */
export async function closeAccount(): Promise<Saved> {
  return save({ active: false, updated_at: new Date().toISOString() });
}
