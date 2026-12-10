import "server-only";

import { getServiceClient } from "@/lib/supabase-server";
import type { InstallerPrices } from "@/lib/structures/pricing/pricing";

// ═══════════════════════════════════════════════════════════════════════════
// An installer's own material prices for the shed and coop designer
// (installer_material_prices). Read by the designer page; saved by the action in app/actions/installer-material-prices.ts.
// ═══════════════════════════════════════════════════════════════════════════

/** Their prices by key; empty when they've set none (or the table isn't there yet) */
export async function installerPricesOf(installerId: string): Promise<InstallerPrices> {
  const { data, error } = await getServiceClient().from("installer_material_prices").select("key, price").eq("installer_id", installerId);
  if (error) {
    console.error("[installer-material-prices] read:", error.message);
    return {};
  }
  return Object.fromEntries((data as { key: string; price: number | string }[]).map((r) => [r.key, Number(r.price)]));
}
