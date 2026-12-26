import { describe, expect, it, vi, beforeEach } from "vitest";

// Settings actions run with the service role, so each one has to check that
// the signed-in installer is changing their own account.

let signedInAs: string | null = "me";
const writes: { table: string; op: string; values?: unknown }[] = [];
let row: Record<string, unknown> = { slug: "s", ref_slug: null };

vi.mock("@/lib/auth", () => ({
  getAuthenticatedUser: async () => (signedInAs ? { id: signedInAs } : null),
  isSelf: async (id: string) => signedInAs === id,
}));
vi.mock("@/lib/cache", () => ({ invalidateInstallerCacheForUser: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) chain[m] = () => chain;
      for (const op of ["update", "insert", "delete"]) chain[op] = (values: unknown) => (writes.push({ table, op, values }), chain);
      const answer = async () => ({ data: row, error: null });
      chain.single = answer;
      chain.maybeSingle = answer;
      chain.then = (ok: (v: unknown) => unknown) => answer().then(ok);
      return chain;
    },
  }),
}));

import { updateInstallerPricing, resetInstallerPricing } from "./pricing";
import { saveMaterialPricing, resetMaterialPricing } from "./material-pricing";
import { createDiscountCode, toggleDiscountCode, deleteDiscountCode, getInstallerDiscountCodes } from "./discount-codes";
import { addBlackoutDate, removeBlackoutDate } from "./blackout-dates";
import { closeAccount, saveDelivery, saveDeposit, saveSalesTax } from "./settings";
import { checkDelivery, checkDeposit } from "@/lib/settings-rules";
import { PRICE_KEYS, PRESET_DISABLED_KEYS, ownPriceCount } from "@/lib/pricing-keys";

beforeEach(() => {
  signedInAs = "me";
  writes.length = 0;
  row = { slug: "s", ref_slug: null, is_pro: true };
});

describe("only the owner can change settings", () => {
  const code = { installerId: "me", code: "SAVE10", discountType: "percent" as const, discountValue: 10 };
  it.each([null, "someone-else"])("refuses when signed in as %s", async (who) => {
    signedInAs = who;
    const results = await Promise.all([
      updateInstallerPricing("me", { standard_slot: 1 }),
      resetInstallerPricing("me"),
      saveMaterialPricing("me", { tote: 1 }),
      resetMaterialPricing("me"),
      createDiscountCode(code),
      toggleDiscountCode("c", "me", true),
      deleteDiscountCode("c", "me"),
      getInstallerDiscountCodes("me"),
      addBlackoutDate("me", "2027-01-01", "2027-01-02"),
      removeBlackoutDate("me", "b"),
    ]);
    expect(results.map((r) => r.success)).toEqual(results.map(() => false));
    expect(writes).toEqual([]);
  });
  it("needs a sign-in for delivery, deposit, tax and closing", async () => {
    signedInAs = null;
    const results = await Promise.all([saveDelivery({ enabled: false, tiers: [], indoor: { enabled: true, fee: 19 } }), saveDeposit({ type: "flat", value: 50 }), saveSalesTax(false), closeAccount()]);
    expect(results.every((r) => !r.ok)).toBe(true);
    expect(writes).toEqual([]);
  });
  it("lets the owner save", async () => {
    expect((await createDiscountCode(code)).success).toBe(true);
    expect((await saveSalesTax(false)).ok).toBe(true);
    expect(writes.map((w) => w.op)).toEqual(["insert", "update"]);
  });
});

describe("prices", () => {
  it("keeps every price there is a box for, raised beds included", async () => {
    const all = Object.fromEntries(PRICE_KEYS.map((k, i) => [k, i + 1]));
    const r = await updateInstallerPricing("me", all);
    expect(r.success).toBe(true);
    expect((writes[0].values as { pricing_config: unknown }).pricing_config).toEqual(all);
    expect(PRICE_KEYS).toContain("raised_bed_legs_18x18x16");
    expect(new Set(PRICE_KEYS).size).toBe(PRICE_KEYS.length);
    expect(ownPriceCount(all)).toBe(PRICE_KEYS.length);
  });
  it("keeps every popular size that's turned off", async () => {
    const off = Object.fromEntries(PRESET_DISABLED_KEYS.map((k) => [k, true]));
    await updateInstallerPricing("me", off);
    expect((writes[0].values as { pricing_config: unknown }).pricing_config).toEqual(off);
    expect(PRESET_DISABLED_KEYS).toContain("bestseller_track_norris_disabled");
  });
  it("lets leaving out a rail take money off, and nothing else", async () => {
    expect((await updateInstallerPricing("me", { addon_pricing: { rail_removal: -15 } })).success).toBe(true);
    expect((await updateInstallerPricing("me", { addon_pricing: { side_panel: -15 } })).success).toBe(false);
  });
  it("refuses a price below zero", async () => {
    expect((await updateInstallerPricing("me", { standard_slot: -1 })).success).toBe(false);
    expect(writes).toEqual([]);
  });
});

describe("delivery and deposit", () => {
  const indoor = { enabled: true, fee: 19 };
  it("saves distances with the label customers see", async () => {
    await saveDelivery({ enabled: true, tiers: [{ max_miles: 25, fee: 0 }, { max_miles: 50, fee: 49.999 }], indoor });
    expect(writes[0].values).toEqual({
      delivery_fee_config: { enabled: true, tiers: [{ max_miles: 25, fee: 0, enabled: true, label: "0-25 mi" }, { max_miles: 50, fee: 50, enabled: true, label: "25-50 mi" }] },
      indoor_delivery_fee_config: indoor,
    });
  });
  it("catches distances out of order and blanks", () => {
    expect(checkDelivery({ enabled: true, tiers: [{ max_miles: 25, fee: 1 }, { max_miles: 25, fee: 2 }], indoor })).toBeTruthy();
    expect(checkDelivery({ enabled: true, tiers: [{ max_miles: 25, fee: NaN }], indoor })).toBeTruthy();
    expect(checkDelivery({ enabled: true, tiers: [], indoor })).toBeTruthy();
    expect(checkDelivery({ enabled: false, tiers: [], indoor })).toBeNull();
  });
  it("holds the 15% minimum and stores the usual deposit as nothing", async () => {
    expect(checkDeposit({ type: "percentage", value: 14 })).toBeTruthy();
    expect(checkDeposit({ type: "percentage", value: 101 })).toBeTruthy();
    expect(checkDeposit({ type: "flat", value: 0 })).toBeTruthy();
    await saveDeposit({ type: "percentage", value: 15 });
    expect(writes[0].values).toEqual({ deposit_config: null });
  });
});
