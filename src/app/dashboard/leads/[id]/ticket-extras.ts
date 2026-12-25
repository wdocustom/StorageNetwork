import "server-only";

// Everything on the job ticket that has to be worked out: materials, cut
// plan, what the installer keeps, the customer's tracking page and add-ons.
// Loaded with the page so the ticket arrives complete.

import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import { generateBuildManifestServer } from "@/app/actions/build-manifest";
import { getNetProfit } from "@/app/actions/fee-engine";
import { getInstallTracking, type InstallTrackingState } from "@/app/actions/install-tracking";
import { getLeadAddons } from "@/app/actions/payments";
import type { LeadAddon } from "@/lib/server/lead-addons";
import { expandPresetUnits, type BuildManifest, type QuoteUnit } from "@/lib/buildEngine.types";
import { calculateNetPurchaseList, normalizeInventory, type NetPurchaseItem } from "@/utils/inventoryManager";
import { isInventoryRackUnit } from "@/utils/rackInventory";
import type { MaterialConfig } from "@/utils/calculateMaterials";
import type { LeadDetail } from "./JobTicketView";
import type { InstallerTicketData } from "./ticket-data";

export interface BuildPlan {
  shopping: NetPurchaseItem[];
  materialCost: number;
  /** Ripped 2×4 rail pieces, on jobs built with 2×4 rails */
  railPieces: number;
  railBoards: number;
  cuts: BuildManifest["cut_plan_visuals"];
  shelving: NonNullable<BuildManifest["shelving_cut_plans"]>;
  overhead: NonNullable<BuildManifest["overhead_cut_plans"]>;
  /** The racks the cut plan covers, in its order (for the drawing) */
  racks: QuoteUnit[];
  /** unitIndex of the mini racks: framed in 2×3s, with narrower strips */
  miniUnits: number[];
}

export interface TicketExtras {
  /** Null until the deposit is paid */
  plan: BuildPlan | null;
  materialCost: number;
  feeAmount: number;
  feeRate: number;
  /** After materials and the platform fee, before any discount */
  netProfit: number;
  tracking: InstallTrackingState | null;
  addons: LeadAddon[];
  tip: number;
}

export async function loadTicketExtras(lead: LeadDetail, installer: InstallerTicketData, deposit: number): Promise<TicketExtras> {
  const units = lead.quote_data ?? [];
  const total = lead.estimated_price || 0;
  const [materials, manifest, tracking, addons] = await Promise.all([
    units.length
      ? calculateMaterialCostServer(units as unknown as MaterialConfig[], installer.materialPrices, installer.inventory).catch((err) => {
          console.error("[JobTicket] materials:", err);
          return null;
        })
      : null,
    units.length && lead.deposit_paid
      ? generateBuildManifestServer(units).catch((err) => {
          console.error("[JobTicket] cut plan:", err);
          return null;
        })
      : null,
    lead.deposit_paid ? getInstallTracking(lead.id) : null,
    lead.deposit_paid ? getLeadAddons(lead.id) : null,
  ]);

  const profit = await getNetProfit({
    totalPrice: total,
    materialCost: materials?.totalCost ?? 0,
    source: lead.source ?? undefined,
    installerId: lead.installer_id ?? undefined,
    actualDepositAmount: deposit > 0 ? deposit : undefined,
  });

  const raw = materials?.rawCounts;
  const built = expandPresetUnits(units); // what the cut plan numbers its units by
  return {
    plan:
      lead.deposit_paid && (raw || manifest)
        ? {
            shopping: raw ? calculateNetPurchaseList(raw, normalizeInventory(installer.inventory)).items : [],
            materialCost: materials?.totalCost ?? 0,
            railPieces: raw?.rails_2x4_pieces ?? 0,
            railBoards: raw?.rails_2x4_boards ?? 0,
            cuts: manifest?.cut_plan_visuals ?? [],
            shelving: manifest?.shelving_cut_plans ?? [],
            overhead: manifest?.overhead_cut_plans ?? [],
            racks: built.filter(isInventoryRackUnit),
            miniUnits: built.flatMap((u, i) => (u.unitType === "mini" ? [i + 1] : [])),
          }
        : null,
    materialCost: materials?.totalCost ?? 0,
    feeAmount: profit.feeAmount,
    feeRate: profit.feeRate,
    netProfit: profit.netProfit,
    tracking: tracking?.tracking ?? null,
    addons: addons?.addons ?? [],
    tip: addons?.tipAmount ?? 0,
  };
}
