"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { designerAccount } from "@/lib/server/designer-access";
import { installerPricesOf } from "@/lib/server/installer-material-prices";
import { PRICE_KEYS, type InstallerPrices } from "@/lib/structures/pricing/pricing";

// ═══════════════════════════════════════════════════════════════════════════
// An installer's own prices for the designer's materials, set from the
// designer's shopping list (tap an item's price). Only
// installers with designer access (and admins); each call works on the
// signed-in installer's own rows.
// ═══════════════════════════════════════════════════════════════════════════

const KEYS = new Set(PRICE_KEYS);
const NO_ACCESS = "Material prices come with designer access.";

type Result = { ok: true; prices: InstallerPrices } | { ok: false; error: string };

/**
 * Save changes: a number sets that item's price, null clears it (back to
 * the store price). Items not named are left as they are.
 */
export async function saveMyMaterialPrices(changes: Record<string, number | null>): Promise<Result> {
  const account = await designerAccount();
  if (!account) return { ok: false, error: NO_ACCESS };

  const set: { installer_id: string; key: string; price: number; updated_at: string }[] = [];
  const clear: string[] = [];
  const now = new Date().toISOString();
  for (const [key, price] of Object.entries(changes ?? {}).slice(0, 500)) {
    if (!KEYS.has(key)) continue;
    if (price === null) clear.push(key);
    else if (typeof price === "number" && Number.isFinite(price) && price > 0 && price < 100000) set.push({ installer_id: account.id, key, price: Math.round(price * 100) / 100, updated_at: now });
    else return { ok: false, error: "Prices must be more than $0 and less than $100,000." };
  }

  const db = getServiceClient();
  if (set.length) {
    const { error } = await db.from("installer_material_prices").upsert(set, { onConflict: "installer_id,key" });
    if (error) {
      console.error("[installer-material-prices] save:", error.message);
      return { ok: false, error: "Couldn't save your prices. Try again." };
    }
  }
  if (clear.length) {
    const { error } = await db.from("installer_material_prices").delete().eq("installer_id", account.id).in("key", clear);
    if (error) {
      console.error("[installer-material-prices] clear:", error.message);
      return { ok: false, error: "Couldn't save your prices. Try again." };
    }
  }
  return { ok: true, prices: await installerPricesOf(account.id) };
}
