import { describe, expect, it } from "vitest";
import { jobMoney } from "@/lib/job-money";
import { byMonth, inPeriod, salesCsv, topRacks, totals } from "@/lib/sales-summary";
import type { Sale } from "@/lib/server/sales";

const sale = (o: Partial<Sale>): Sale => ({ id: "a", name: "Dana", phone: null, email: null, place: null, paidOn: "2026-05-02", sales: 100, discount: 0, tax: 0, tip: 0, feeRate: 0.03, fee: 3, partner: 0, kept: 57, materials: 40, racks: [], custom: false, ...o });

describe("jobMoney", () => {
  const job = { estimated_price: 1000, discount_amount: 100, sales_tax_amount: 60, tip_amount: 20, source: "installer_manual" };
  it("takes off the discount, materials and fee, and leaves tax out", () => {
    expect(jobMoney(job, 300)).toMatchObject({ sales: 900, tax: 60, fee: 30, kept: 590 });
  });
  it("charges the network rate on customers Storage Network brought in", () => {
    expect(jobMoney({ ...job, source: "platform" }, 0).fee).toBe(150);
    expect(jobMoney({ ...job, source: null }, 0).fee).toBe(150);
  });
  it("uses a waived fee, then the installer's own rate", () => {
    expect(jobMoney({ ...job, fee_status: "waived" }, 0, 0.1).fee).toBe(0);
    expect(jobMoney(job, 0, "0").fee).toBe(0);
    expect(jobMoney(job, 0, 0.05).fee).toBe(50);
    expect(jobMoney(job, 0, 9).feeRate).toBe(0.25);
  });
  it("takes off a referral partner's cut and shows a loss as a loss", () => {
    expect(jobMoney({ ...job, partner_cut_cents: 5000 }, 2000).kept).toBe(-1160);
  });
  it("reads amounts the database sends as text", () => {
    expect(jobMoney({ ...job, estimated_price: "1000.00", discount_amount: "100.00" }, 0).sales).toBe(900);
  });
});

describe("sales summary", () => {
  const list = [sale({ paidOn: "2026-12-01", racks: ["4 wide, 2 tall", "2 wide, 4 tall"] }), sale({ paidOn: "2026-10-31", racks: ["4 wide, 2 tall"], sales: 50.5 }), sale({ paidOn: "2025-12-31" })];
  it("filters by month and year", () => {
    expect(inPeriod(list, "month", "2026-12-26")).toHaveLength(1);
    expect(inPeriod(list, "year", "2026-12-26")).toHaveLength(2);
    expect(inPeriod(list, "all", "2026-12-26")).toHaveLength(3);
  });
  it("adds up", () => expect(totals(list)).toMatchObject({ sales: 250.5, fee: 9 }));
  it("fills in months with nothing sold, and crosses the year", () => {
    const m = byMonth(list);
    expect(m.slice(0, 3)).toEqual([{ month: "2026-12", sales: 100 }, { month: "2026-11", sales: 0 }, { month: "2026-10", sales: 50.5 }]);
    expect(m).toHaveLength(12);
    expect(byMonth(list.slice(0, 2))).toHaveLength(3);
    expect(byMonth([])).toEqual([]);
  });
  it("counts the sizes sold most", () => expect(topRacks(list)[0]).toEqual({ size: "4 wide, 2 tall", count: 2 }));
  it("makes a spreadsheet that can't run a customer's name as a formula", () => {
    const lines = salesCsv([sale({ name: '=HYPERLINK("x")', kept: -5 })]).trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('"2026-05-02","\'=HYPERLINK(""x"")","",100.00,0.00,0.00,3.00,0.00,40.00,-5.00');
  });
});
