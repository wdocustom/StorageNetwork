import "server-only";

// Everything on the job ticket that has to be worked out: materials, cut
// plan, what the installer keeps, the customer's tracking page and add-ons.
// Loaded with the page so the ticket arrives complete.

import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import { generateBuildManifestServer } from "@/app/actions/build-manifest";
import { getInstallTracking, type InstallTrackingState } from "@/app/actions/install-tracking";
import { loadLeadAddons, type LeadAddon } from "@/lib/server/lead-addons";
import { jobMoney } from "@/lib/job-money";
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
  /** The referral partner's cut, when one sent the customer */
  partnerCut: number;
  /** After materials, the platform fee and any partner cut, before any discount */
  netProfit: number;
  tracking: InstallTrackingState | null;
  addons: LeadAddon[];
  tip: number;
}

export async function loadTicketExtras(lead: LeadDetail, installer: InstallerTicketData): Promise<TicketExtras> {
  // Once paid, what's in the garage today has nothing to do with this job's cost
  const units = lead.quote_data ?? [];
  const [materials, manifest, tracking, addons] = await Promise.all([
    units.length
      ? calculateMaterialCostServer(units as unknown as MaterialConfig[], installer.materialPrices, lead.status === "paid" ? null : installer.inventory).catch((err) => {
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
    lead.deposit_paid ? loadLeadAddons(lead.id) : null,
  ]);

  const materialCost = materials?.totalCost ?? 0;
  // The card takes the discount off itself, so an unsaved one can show
  const profit = jobMoney({ ...lead, discount_amount: 0 }, materialCost, installer.feeOverride);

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
    materialCost,
    feeAmount: profit.fee,
    partnerCut: profit.partner,
    feeRate: profit.feeRate,
    netProfit: profit.kept,
    tracking: tracking?.tracking ?? null,
    addons: addons?.addons ?? [],
    tip: addons?.tip ?? 0,
  };
}
