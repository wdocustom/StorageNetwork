import "server-only";

// Everything the Sales page shows, read in one pass. The caller verifies userId.

import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import { toInstallerTicketData } from "@/app/dashboard/leads/[id]/ticket-data";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { jobMoney, type JobMoney, type JobMoneyFields } from "@/lib/job-money";
import { computeBalanceDue, type BalanceFields } from "@/lib/lead-money";
import { getServiceClient } from "@/lib/supabase-server";
import type { MaterialConfig } from "@/utils/calculateMaterials";

export interface Sale extends JobMoney {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  place: string | null;
  /** "YYYY-MM-DD" */
  paidOn: string;
  materials: number;
  /** Rack sizes on the job, "4 wide, 2 tall", one entry per rack */
  racks: string[];
  /** Has typed-in items the materials estimate can't price */
  custom: boolean;
}

export interface SalesData {
  sales: Sale[];
  toCollect: { amount: number; jobs: number };
  /** False when the jobs couldn't be read, so $0 isn't shown as fact */
  ok: boolean;
}

interface Row extends JobMoneyFields, BalanceFields {
  id: string;
  estimated_price: number | null;
  discount_amount: number | null;
  sales_tax_amount: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  address: string | null;
  delivery_address_line1: string | null;
  delivery_address_city: string | null;
  quote_data: QuoteUnit[] | null;
  paid_at: string | null;
  completed_at: string | null;
  created_at: string;
}

const MONEY = "estimated_price, discount_amount, sales_tax_amount, deposit_amount, deposit_paid";
const COLUMNS = `id, customer_name, customer_phone, customer_email, address, delivery_address_line1, delivery_address_city, quote_data, paid_at, completed_at, created_at, source, fee_status, tip_amount, partner_cut_cents, ${MONEY}`;

/** The US calendar day; close enough at midnight for every zone installers work in. */
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

/** "4 wide, 2 tall", or null for anything that isn't a tote rack. */
export function rackSize(u: Pick<QuoteUnit, "cols" | "rows" | "unitType" | "shelvingConfigId" | "overheadGridPresetId">): string | null {
  if (!u.cols || !u.rows || u.shelvingConfigId || u.overheadGridPresetId) return null;
  return `${u.unitType === "mini" ? "Mini, " : ""}${u.cols} wide, ${u.rows} tall`;
}

export async function loadSales(userId: string): Promise<SalesData> {
  const db = getServiceClient();
  const [paid, open, profile] = await Promise.all([
    db.from("leads").select(COLUMNS).eq("installer_id", userId).in("status", ["paid", "completed"]).order("created_at", { ascending: false }),
    // Same jobs as Today and the Active tab
    db
      .from("leads")
      .select(MONEY)
      .eq("installer_id", userId)
      .or("deposit_paid.eq.true,status.eq.payment_pending")
      .not("status", "in", '("paid","completed","cancelled","archived","pending_payment","expired")'),
    db.from("profiles").select("material_pricing_config, platform_fee_override").eq("id", userId).single(),
  ]);
  for (const r of [paid, open, profile]) if (r.error) console.error("[Sales]", r.error.message);

  const { materialPrices } = toInstallerTicketData(profile.data);
  const sales = await Promise.all(
    ((paid.data ?? []) as unknown as Row[]).map(async (l): Promise<Sale> => {
      const units = Array.isArray(l.quote_data) ? l.quote_data : [];
      const materials = units.length
        ? await calculateMaterialCostServer(units as unknown as MaterialConfig[], materialPrices).then(
            (m) => m.totalCost,
            (err) => {
              console.error("[Sales] materials:", err);
              return 0;
            },
          )
        : 0;
      return {
        id: l.id,
        name: l.customer_name || "Customer",
        phone: l.customer_phone,
        email: l.customer_email,
        place: [l.delivery_address_line1, l.delivery_address_city].filter(Boolean).join(", ") || l.address || null,
        paidOn: dayKey(l.paid_at ?? l.completed_at ?? l.created_at),
        ...jobMoney(l, materials, profile.data?.platform_fee_override),
        materials,
        racks: units.map(rackSize).filter((s): s is string => !!s),
        custom: units.some((u) => !u.cols && !u.shelvingConfigId && (u.price ?? 0) > 0),
      };
    }),
  );
  sales.sort((a, b) => b.paidOn.localeCompare(a.paidOn));

  const due = ((open.data ?? []) as unknown as BalanceFields[]).map(computeBalanceDue).filter((n) => n > 0);
  return { sales, toCollect: { amount: due.reduce((a, b) => a + b, 0), jobs: due.length }, ok: !paid.error };
}
