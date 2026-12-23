"use server";

import { getServiceClient } from "@/lib/supabase-server";
import zipcodes from "@/lib/zipcodes";
import { roundMoney, calculateBalanceDue } from "@/utils/mathHelpers";
import { isDirectLeadSource } from "@/lib/lead-source";
import { parsePostalCode, regionCodeFromLookup } from "@/lib/geo/postal";

// ═══════════════════════════════════════════════════════════════════════════
// Fee Engine — Black Box
//
// All fee calculations, deposit math, tax lookups, and profit calculations
// happen here. The client NEVER sees fee formulas, rate constants, or
// pricing decision trees. It only receives computed display values.
//
// This is the single source of truth for:
//   - Deposit rate (default 15%, installer-configurable)
//   - Fee rates (network 15%, maintenance 3%)
//   - State sales tax rates
//   - Net profit calculations
//   - Build page profit breakdown
//
// The browser bundle contains zero knowledge of how any of these are derived.
// ═══════════════════════════════════════════════════════════════════════════

const supabase = getServiceClient();

// ── Fee Constants (server-only, never shipped to client) ─────────────────
const DEPOSIT_RATE = 0.15;
const NETWORK_FEE_RATE = 0.15;
const MAINTENANCE_FEE_RATE = 0.03;

// ── Pricing Constants (server-only) ─────────────────────────────────────
const PRICE_PER_SLOT = 30;
const TOTE_PRICE = 12;
const WHEELS_PRICE = 65;

// ── State Tax Rates (server-only) ────────────────────────────────────────
const STATE_TAX_RATES: Record<string, number> = {
  AL: 0.04, AK: 0.00, AZ: 0.056, AR: 0.065, CA: 0.0725,
  CO: 0.029, CT: 0.0635, DE: 0.00, FL: 0.06, GA: 0.04,
  HI: 0.04, ID: 0.06, IL: 0.0625, IN: 0.07, IA: 0.06,
  KS: 0.065, KY: 0.06, LA: 0.0445, ME: 0.055, MD: 0.06,
  MA: 0.0625, MI: 0.06, MN: 0.06875, MS: 0.07, MO: 0.04225,
  MT: 0.00, NE: 0.055, NV: 0.0685, NH: 0.00, NJ: 0.06625,
  NM: 0.05125, NY: 0.04, NC: 0.0475, ND: 0.05, OH: 0.0575,
  OK: 0.045, OR: 0.00, PA: 0.06, RI: 0.07, SC: 0.06,
  SD: 0.045, TN: 0.07, TX: 0.0625, UT: 0.0485, VT: 0.06,
  VA: 0.053, WA: 0.065, WV: 0.06, WI: 0.05, WY: 0.04,
  DC: 0.06,
};

// ── Canadian Province / Territory Rates (server-only) ────────────────────
// Combined consumer rate on goods + installation services:
//   GST 5% everywhere; HST provinces fold the provincial part into one tax;
//   BC/MB/SK add a separate PST/RST; Quebec adds QST (9.975%).
// Nova Scotia's HST dropped 15% → 14% on 2025-04-01.
// Installers under the CRA $30k small-supplier threshold needn't register —
// that's what the per-installer sales_tax_enabled toggle is for.
// No province code collides with a US state code, so both share one lookup.
const PROVINCE_TAX_RATES: Record<string, number> = {
  AB: 0.05,                         // GST
  BC: 0.12,                         // GST 5% + PST 7%
  MB: 0.12,                         // GST 5% + RST 7%
  NB: 0.15,                         // HST
  NL: 0.15,                         // HST
  NS: 0.14,                         // HST
  NT: 0.05,                         // GST
  NU: 0.05,                         // GST
  ON: 0.13,                         // HST
  PE: 0.15,                         // HST
  QC: 0.14975,                      // GST 5% + QST 9.975%
  SK: 0.11,                         // GST 5% + PST 6%
  YT: 0.05,                         // GST
};

const REGION_TAX_RATES: Record<string, number> = { ...STATE_TAX_RATES, ...PROVINCE_TAX_RATES };

// ── Deposit Config Types ─────────────────────────────────────────────────

export interface DepositConfig {
  type: "percentage" | "flat";
  value: number; // percentage (e.g. 25 = 25%) or flat dollar amount
}

// ── Sales Tax Toggle ─────────────────────────────────────────────────────

async function isInstallerTaxEnabled(installerId: string): Promise<boolean> {
  const { data } = await supabase
    .from("profiles")
    .select("sales_tax_enabled")
    .eq("id", installerId)
    .single();
  return data?.sales_tax_enabled !== false;
}

// ── Shared Types (safe to export — these are just shapes, no values) ────

export interface SalesTaxResult {
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  stateName: string;
}

export interface NetProfitResult {
  totalPrice: number;
  depositAmount: number;      // the customer deposit (installer-configurable, min 15%)
  feeAmount: number;          // platform fee (15% network or 3% maintenance)
  customerBalance: number;    // what customer owes at install (totalPrice - deposit)
  installerTakeHome: number;  // installer's total after fees (totalPrice - fee)
  estMaterials: number;
  netProfit: number;
  feeRate: number;
  feeLabel: string;
  // Legacy aliases (kept for backward compat with build page)
  amountToCollect: number;    // = installerTakeHome
}

export interface BuildFeeBreakdown {
  networkFeePercent: string;
  networkFeeAmount: number;
  networkCollect: number;
  networkNetProfit: number;
  directFeePercent: string;
  directFeeAmount: number;
  directCollect: number;
  directNetProfit: number;
  depositAmount: number;
  depositLabel: string;        // e.g. "15%", "25%", "$200"
}

// ── Deposit Helpers (server-only) ────────────────────────────────────────

/**
 * Fetch the installer's custom deposit config from the database.
 * Returns null if no custom config is set (use default 15%).
 */
async function getInstallerDepositConfig(installerId: string): Promise<DepositConfig | null> {
  const { data } = await supabase
    .from("profiles")
    .select("deposit_config")
    .eq("id", installerId)
    .single();

  if (!data?.deposit_config) return null;

  const config = data.deposit_config as DepositConfig;
  if (config.type && typeof config.value === "number" && config.value > 0) {
    return config;
  }
  return null;
}

/**
 * Calculate deposit from config, enforcing the 15% minimum floor.
 * The deposit must always be at least 15% of the total to cover
 * the platform's network lead fee.
 */
function computeDeposit(grandTotal: number, config: DepositConfig | null): number {
  const minimumDeposit = roundMoney(grandTotal * DEPOSIT_RATE);

  if (!config) return minimumDeposit;

  let customDeposit: number;
  if (config.type === "flat") {
    customDeposit = roundMoney(config.value);
  } else {
    // percentage — stored as whole number (e.g. 25 = 25%)
    const rate = config.value / 100;
    customDeposit = roundMoney(grandTotal * rate);
  }

  // Floor: deposit must cover the platform's 15% network fee
  return Math.max(customDeposit, minimumDeposit);
}

/**
 * Build a human-readable label for the deposit (e.g. "15%", "25%", "$200").
 * Used for UI display — never reveals the rate constant itself.
 */
function depositLabel(config: DepositConfig | null): string {
  if (!config) return "15%";
  if (config.type === "flat") return `$${config.value}`;
  return `${config.value}%`;
}

// ── Server Actions ───────────────────────────────────────────────────────

/**
 * Calculate the deposit amount for a given grand total.
 * If installerId is provided, uses the installer's custom deposit config.
 * Deposit is always at least 15% of the total (to cover platform fees).
 * Client never sees the deposit rate constant.
 */
export async function getDepositAmount(grandTotal: number, installerId?: string): Promise<number> {
  if (!installerId) {
    return roundMoney(grandTotal * DEPOSIT_RATE);
  }

  const config = await getInstallerDepositConfig(installerId);
  return computeDeposit(grandTotal, config);
}

/**
 * Deposit owed on a post-deposit add-on (e.g. a plywood top added after the
 * job's deposit was paid): the add-on amount × the deposit rate this JOB was
 * booked at, so whatever deposit the installer uses carries over:
 *
 *   25% percentage config — $1,050 job paid $262.50 → rate 25% → $150 top owes $37.50
 *   $200 flat config      — $1,050 job paid $200    → rate 19.05% → $150 top owes $28.57
 *
 * `jobDepositRate` is the job's original deposit ÷ original total (the
 * caller derives it from the lead). Using the booked rate rather than the
 * installer's current setting keeps an add-on consistent with what the
 * customer agreed to even if the installer changes their deposit setting
 * later. When the rate can't be derived (legacy lead with no deposit
 * recorded), falls back to the installer's percentage config. The 15% floor
 * always applies, same as every deposit.
 */
export async function getAddonDepositAmount(
  addonAmount: number,
  installerId?: string,
  jobDepositRate?: number | null
): Promise<number> {
  if (jobDepositRate && Number.isFinite(jobDepositRate) && jobDepositRate > 0) {
    const rate = Math.max(Math.min(jobDepositRate, 1), DEPOSIT_RATE);
    return roundMoney(addonAmount * rate);
  }
  const config = installerId ? await getInstallerDepositConfig(installerId) : null;
  // A flat config describes a whole job, not each add-on — without a booked
  // rate to go on, only a percentage config can be applied to an add-on.
  return computeDeposit(addonAmount, config?.type === "percentage" ? config : null);
}

/**
 * Get the deposit display label for an installer (e.g. "15%", "25%", "$200").
 * Used by UI components to show what the deposit rate is.
 */
export async function getDepositLabel(installerId?: string): Promise<string> {
  if (!installerId) return "15%";

  const config = await getInstallerDepositConfig(installerId);
  return depositLabel(config);
}

/**
 * Calculate sales tax for a given subtotal and state.
 * All 50 state tax rates stay server-side.
 * If installerId is provided, returns zero tax when the installer has
 * disabled sales tax in their profile settings.
 */
export async function getSalesTax(
  subtotal: number,
  stateCode: string,
  installerId?: string
): Promise<SalesTaxResult> {
  const state = stateCode.toUpperCase().trim();

  if (installerId) {
    const enabled = await isInstallerTaxEnabled(installerId);
    if (!enabled) {
      return { taxRate: 0, taxAmount: 0, subtotal, total: subtotal, stateName: state };
    }
  }

  const taxRate = REGION_TAX_RATES[state] ?? 0;
  const taxAmount = roundMoney(subtotal * taxRate);
  const total = roundMoney(subtotal + taxAmount);
  return { taxRate, taxAmount, subtotal, total, stateName: state };
}

/**
 * Look up the 2-letter region — US state or Canadian province — for a ZIP or
 * postal code. Returns null if invalid or not in the dataset (e.g. typo,
 * P.O. box prefix).
 */
export async function getStateFromZip(zip: string): Promise<string | null> {
  const postal = parsePostalCode(zip);
  if (!postal) return null;
  return regionCodeFromLookup(zipcodes.lookup(postal.key));
}

/**
 * Estimate sales tax at quote-creation time, deriving the state from a ZIP.
 * Returns the same shape as getSalesTax, plus the resolved stateCode (or null
 * when the ZIP can't be mapped to a state).
 * If installerId is provided, respects the installer's sales_tax_enabled flag.
 */
export async function getEstimatedSalesTax(
  taxableAmount: number,
  zip: string,
  installerId?: string
): Promise<SalesTaxResult & { stateCode: string | null }> {
  const stateCode = await getStateFromZip(zip);
  if (!stateCode) {
    return {
      taxRate: 0,
      taxAmount: 0,
      subtotal: taxableAmount,
      total: taxableAmount,
      stateName: "",
      stateCode: null,
    };
  }
  const result = await getSalesTax(taxableAmount, stateCode, installerId);
  return { ...result, stateCode };
}

/**
 * Calculate the installer's true net profit after fees and materials.
 * Network leads: 15% fee. Direct leads: 3% maintenance fee.
 * Deposit uses installer's custom config (if set).
 */
export async function getNetProfit(input: {
  totalPrice: number;
  materialCost: number;
  source?: string;
  installerId?: string;
  /** When provided, use this deposit instead of re-computing from config */
  actualDepositAmount?: number;
}): Promise<NetProfitResult> {
  const { totalPrice, materialCost, source, installerId, actualDepositAmount } = input;

  const isDirectLead = isDirectLeadSource(source);
  let feeRate: number;
  let feeLabel: string;

  if (!isDirectLead) {
    feeRate = NETWORK_FEE_RATE;
    feeLabel = "Network Lead Fee (15%)";
  } else {
    feeRate = MAINTENANCE_FEE_RATE;
    feeLabel = "Maintenance Fee (3%)";
  }

  const feeAmount = roundMoney(totalPrice * feeRate);

  // Use actual deposit if provided, otherwise compute from installer's config
  let depositAmount: number;
  if (actualDepositAmount !== undefined && actualDepositAmount > 0) {
    depositAmount = actualDepositAmount;
  } else {
    const config = installerId ? await getInstallerDepositConfig(installerId) : null;
    depositAmount = computeDeposit(totalPrice, config);
  }

  const customerBalance = calculateBalanceDue(totalPrice, depositAmount);
  const installerTakeHome = roundMoney(totalPrice - feeAmount);
  const netProfit = Math.max(0, roundMoney(installerTakeHome - materialCost));

  return {
    totalPrice,
    depositAmount,
    feeAmount,
    customerBalance,
    installerTakeHome,
    amountToCollect: installerTakeHome, // legacy alias
    estMaterials: materialCost,
    netProfit,
    feeRate,
    feeLabel,
  };
}

/**
 * Fee breakdown for the build page profit calculator.
 * Returns display-ready values — no fee constants exposed to the client.
 * Uses installer's custom deposit config if installerId provided.
 */
export async function getBuildFeeBreakdown(
  jobPrice: number,
  materialsCost: number,
  installerId?: string
): Promise<BuildFeeBreakdown> {
  const networkFee = roundMoney(jobPrice * NETWORK_FEE_RATE);
  const directFee = roundMoney(jobPrice * MAINTENANCE_FEE_RATE);

  // Use installer's custom deposit config
  const config = installerId ? await getInstallerDepositConfig(installerId) : null;
  const deposit = computeDeposit(jobPrice, config);

  return {
    networkFeePercent: "15%",
    networkFeeAmount: networkFee,
    networkCollect: Math.round(jobPrice * (1 - NETWORK_FEE_RATE)),
    networkNetProfit: Math.max(0, Math.round(jobPrice * (1 - NETWORK_FEE_RATE) - materialsCost)),
    directFeePercent: "3%",
    directFeeAmount: directFee,
    directCollect: Math.round(jobPrice * (1 - MAINTENANCE_FEE_RATE)),
    directNetProfit: Math.max(0, Math.round(jobPrice * (1 - MAINTENANCE_FEE_RATE) - materialsCost)),
    depositAmount: deposit,
    depositLabel: depositLabel(config),
  };
}

/**
 * Get pricing constants for build page calculations.
 * Constants stay server-side — client only gets the values it needs.
 */
export async function getPricingConstants(): Promise<{
  pricePerSlot: number;
  totePrice: number;
  wheelsPrice: number;
}> {
  return {
    pricePerSlot: PRICE_PER_SLOT,
    totePrice: TOTE_PRICE,
    wheelsPrice: WHEELS_PRICE,
  };
}
