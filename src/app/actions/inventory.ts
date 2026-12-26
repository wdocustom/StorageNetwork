"use server";

// Changing the signed-in installer's own stock. Finished jobs come out of it
// in lib/server/inventory.ts.

import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getInstallerInventory } from "@/lib/server/inventory";
import { normalizeInventory, type MaterialInventory } from "@/utils/inventoryManager";

/**
 * Save the counts they changed. Anything not sent stays as it is now, so a
 * job finished while the page was open isn't put back.
 */
export async function setMyInventory(patch: Partial<MaterialInventory>): Promise<{ success: boolean; error?: string }> {
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, error: "Please sign in again." };
  try {
    const merged = normalizeInventory({ ...(await getInstallerInventory(user.id)), ...patch });
    const { error } = await getServiceClient().from("profiles").update({ material_inventory: merged }).eq("id", user.id);
    if (error) throw new Error(error.message);
    return { success: true };
  } catch (err) {
    console.error("[Inventory] save:", err);
    return { success: false, error: "That didn't save. Please try again." };
  }
}
