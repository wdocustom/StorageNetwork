// ═══════════════════════════════════════════════════════════════════════════
// What a job earns, worked out one way for Today, Sales and the job ticket.
//
//   sales = job price − discount          (no sales tax: that isn't theirs)
//   kept  = sales + tip − materials − platform fee − referral partner's cut
//
// Materials are an estimate, so `kept` is always shown as "about".
// ═══════════════════════════════════════════════════════════════════════════

import { platformFeeRateForSource } from "@/lib/lead-source";
import { roundMoney } from "@/utils/mathHelpers";

export interface JobMoneyFields {
  estimated_price: number | string | null;
  discount_amount?: number | string | null;
  sales_tax_amount?: number | string | null;
  tip_amount?: number | string | null;
  partner_cut_cents?: number | null;
  source: string | null;
  fee_status?: string | null;
}

export interface JobMoney {
  sales: number;
  discount: number;
  tax: number;
  tip: number;
  feeRate: number;
  fee: number;
  partner: number;
  kept: number;
}

/** 0 on a waived job, else the installer's own rate, else the rate for where the customer came from. */
export function jobFeeRate(job: Pick<JobMoneyFields, "source" | "fee_status">, feeOverride?: number | string | null): number {
  if (job.fee_status === "waived") return 0;
  if (feeOverride !== null && feeOverride !== undefined) return Math.max(0, Math.min(Number(feeOverride) || 0, 0.25));
  return platformFeeRateForSource(job.source);
}

export function jobMoney(job: JobMoneyFields, materials: number, feeOverride?: number | string | null): JobMoney {
  const price = Number(job.estimated_price) || 0;
  const discount = Number(job.discount_amount) || 0;
  const tip = Number(job.tip_amount) || 0;
  const feeRate = jobFeeRate(job, feeOverride);
  const fee = roundMoney(price * feeRate);
  const partner = (job.partner_cut_cents ?? 0) / 100;
  const sales = roundMoney(Math.max(0, price - discount));
  return {
    sales,
    discount,
    tax: Number(job.sales_tax_amount) || 0,
    tip,
    feeRate,
    fee,
    partner,
    kept: roundMoney(sales + tip - materials - fee - partner),
  };
}
