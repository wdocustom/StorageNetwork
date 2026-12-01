import { describe, expect, it } from "vitest";
import {
  TOTE_PLAN_SALE_CENTS,
  TOTE_PLAN_SALE_SINCE,
  TOTE_PLAN_TIERS,
  TOTE_PLAN_UPGRADE_PRICE,
  totePlanPricePaid,
} from "./tote-plans";

describe("tote plan sale", () => {
  it("charges list price minus the sale on both tiers", () => {
    expect(TOTE_PLAN_TIERS.pdf.listPrice).toBe(1900);
    expect(TOTE_PLAN_TIERS.interactive.listPrice).toBe(2900);
    expect(TOTE_PLAN_TIERS.pdf.price).toBe(1900 - TOTE_PLAN_SALE_CENTS);
    expect(TOTE_PLAN_TIERS.interactive.price).toBe(2900 - TOTE_PLAN_SALE_CENTS);
  });

  it("keeps the PDF → interactive upgrade at the list difference", () => {
    expect(TOTE_PLAN_UPGRADE_PRICE).toBe(1000);
  });

  it("prices analytics by when the plan was bought", () => {
    expect(totePlanPricePaid("pdf", "2026-10-20T10:40:00Z")).toBe(1900);
    expect(totePlanPricePaid("pdf", `${TOTE_PLAN_SALE_SINCE}T15:00:00Z`)).toBe(TOTE_PLAN_TIERS.pdf.price);
  });
});

describe("Cyber Monday flash sale window", () => {
  it("runs from Mon 12 am to Tue 11:59 pm Central", async () => {
    const { planFlashSaleOn, TOTE_PLAN_FLASH_SALE } = await import("./tote-plans");
    expect(TOTE_PLAN_FLASH_SALE.price).toBe(900);
    expect(planFlashSaleOn(Date.parse("2026-11-30T05:59:59Z"))).toBe(false);
    expect(planFlashSaleOn(Date.parse("2026-11-30T06:00:00Z"))).toBe(true);
    expect(planFlashSaleOn(Date.parse("2026-12-02T05:59:59Z"))).toBe(true);
    expect(planFlashSaleOn(Date.parse("2026-12-02T06:00:00Z"))).toBe(false);
  });
});

describe("totePlanPurchaseLabel", () => {
  it("names the design and the tote brand it was designed for", async () => {
    const { parseTotePlanDesign, totePlanPurchaseLabel } = await import("./tote-plans");
    // As stored on a real purchase (build_config)
    const stored = { units: [{ cols: 2, rows: 3, hasTop: true, sideways: true, toteType: "HDX", hasWheels: true }] };
    expect(totePlanPurchaseLabel(parseTotePlanDesign(stored)!)).toBe("2×3 Sideways Tote Organizer · HDX · 6 totes");
    const gm = { units: [{ cols: 4, rows: 4, toteType: "GM", hasWheels: true, hasTop: true }] };
    expect(totePlanPurchaseLabel(parseTotePlanDesign(gm)!)).toBe("4×4 Tote Organizer · Greenmade · 16 totes");
    const system = { units: [{ cols: 4, rows: 4, toteType: "HDX" }, { cols: 3, rows: 4, toteType: "GM" }] };
    expect(totePlanPurchaseLabel(parseTotePlanDesign(system)!)).toBe("2-Unit Tote Organizer System (4×4 + 3×4) · HDX + Greenmade · 28 totes");
    const mini = { units: [{ cols: 3, rows: 3, toteType: "MINI", hasTop: true }] };
    expect(totePlanPurchaseLabel(parseTotePlanDesign(mini)!)).toBe("3×3 Mini Tote Rack · HDX 6.5 qt · 9 totes");
  });
});
