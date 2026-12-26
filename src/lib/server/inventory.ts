import "server-only";

// An installer's materials on hand. The caller verifies whose they are.

import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import type { StockJob } from "@/lib/stock";
import { getServiceClient } from "@/lib/supabase-server";
import type { MaterialConfig } from "@/utils/calculateMaterials";
import { toInstallDateKey } from "@/utils/installDate";
import { calculateInventoryAfterJob, normalizeInventory, type MaterialInventory, type RawJobNeeds } from "@/utils/inventoryManager";

/** Throws when it can't be read: an empty shelf here would be saved over the real one. */
export async function getInstallerInventory(installerId: string): Promise<MaterialInventory> {
  const { data, error } = await getServiceClient().from("profiles").select("material_inventory").eq("id", installerId).single();
  if (error) throw new Error(`Couldn't read inventory: ${error.message}`);
  return normalizeInventory(data?.material_inventory);
}

/** Take a finished job's materials out of stock, and keep what's left over. */
export async function updateInventoryAfterJob(installerId: string, rawJobNeeds: RawJobNeeds): Promise<{ success: boolean; inventory: MaterialInventory }> {
  const current = await getInstallerInventory(installerId);
  const updated = calculateInventoryAfterJob(rawJobNeeds, current);
  const { error } = await getServiceClient().from("profiles").update({ material_inventory: updated }).eq("id", installerId);
  if (error) {
    console.error("[Inventory] Update failed:", error);
    return { success: false, inventory: current };
  }
  return { success: true, inventory: updated };
}

export interface StockData {
  inventory: MaterialInventory;
  use2x4Rails: boolean;
  /** Booked jobs still to build, and what each one takes */
  jobs: StockJob[];
  /** False when the jobs couldn't be read, so none isn't shown as fact */
  jobsOk: boolean;
}

/** Null when the stock itself couldn't be read, so it isn't shown as empty. */
export async function loadStock(userId: string): Promise<StockData | null> {
  const db = getServiceClient();
  const [profile, leads] = await Promise.all([
    db.from("profiles").select("material_inventory, pricing_config").eq("id", userId).single(),
    // Finished jobs have already come out of stock
    db
      .from("leads")
      .select("id, customer_name, scheduled_at, quote_data")
      .eq("installer_id", userId)
      .eq("deposit_paid", true)
      .not("status", "in", '("payment_pending","paid","completed","cancelled","archived","pending_payment","expired")')
      .order("scheduled_at", { nullsFirst: false })
      .limit(50),
  ]);
  if (profile.error) {
    console.error("[Inventory]", profile.error.message);
    return null;
  }
  if (leads.error) console.error("[Inventory] jobs:", leads.error.message);

  const jobs = await Promise.all(
    (leads.data ?? []).map(async (l): Promise<StockJob | null> => {
      const units = Array.isArray(l.quote_data) ? (l.quote_data as unknown as MaterialConfig[]) : [];
      if (units.length === 0) return null;
      try {
        const { rawCounts } = await calculateMaterialCostServer(units);
        return { id: l.id, name: l.customer_name || "Customer", date: toInstallDateKey(l.scheduled_at), needs: rawCounts };
      } catch (err) {
        console.error("[Inventory] materials:", l.id, err);
        return null;
      }
    })
  );
  return {
    inventory: normalizeInventory(profile.data?.material_inventory),
    use2x4Rails: (profile.data?.pricing_config as Record<string, unknown> | null)?.use_2x4_rails === true,
    jobs: jobs.filter((j): j is StockJob => !!j),
    jobsOk: !leads.error,
  };
}
