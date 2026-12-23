import { describe, it, expect } from "vitest";
import { normalizeExtras, priceBooking, readExtras } from "./tote-extras";

const extras = readExtras([
  { id: "week", name: "Extra week", price_cents: 4900, max_qty: 4, adds_days: 7, adds_totes: 0 },
  { id: "totes", name: "10 more totes", price_cents: 3900, max_qty: 3, adds_days: 0, adds_totes: 10 },
  { id: "dolly", name: "Dolly", price_cents: 1500, max_qty: 1, adds_days: 0, adds_totes: 0 },
]);
const base = { price_cents: 12900, tote_count: 30, duration_days: 14 };

describe("checkout extras", () => {
  it("adds price, days and totes for what was picked", () => {
    const p = priceBooking(base, extras, { week: 2, totes: 1, dolly: 1 });
    expect(p.totalCents).toBe(12900 + 9800 + 3900 + 1500);
    expect(p.days).toBe(28);
    expect(p.totes).toBe(40);
    expect(p.lines.map((l) => [l.name, l.qty])).toEqual([["Extra week", 2], ["10 more totes", 1], ["Dolly", 1]]);
  });

  it("ignores unknown extras, caps quantities, and drops negatives", () => {
    const p = priceBooking(base, extras, { week: 99, dolly: -3, hacked: 5 } as Record<string, number>);
    expect(p.lines).toEqual([{ id: "week", name: "Extra week", unit_cents: 4900, qty: 4 }]);
    expect(p.totalCents).toBe(12900 + 4 * 4900);
  });

  it("with nothing picked, is just the package", () => {
    expect(priceBooking(base, extras, undefined)).toMatchObject({ totalCents: 12900, days: 14, totes: 30, lines: [] });
  });

  it("checks what a business saves", () => {
    expect(normalizeExtras([{ name: "", price_cents: 100 }]).ok).toBe(false);
    expect(normalizeExtras([{ name: "Dolly", price_cents: -1 }]).ok).toBe(false);
    const ok = normalizeExtras([{ name: "Dolly", price_cents: 1500 }, { name: "Dolly", price_cents: 1500 }]);
    expect(ok.ok && ok.extras.map((x) => x.id)).toEqual(["dolly", "dolly-2"]);
  });
});

describe("dollies", () => {
  it("adds the package's dollies and the extras'", () => {
    const n = normalizeExtras([{ id: "d", name: "Dolly", price_cents: 1500, max_qty: 4, adds_dollies: 1 }] as never);
    expect(n.ok).toBe(true);
    const extras = n.ok ? n.extras : [];
    expect(priceBooking({ price_cents: 100, tote_count: 10, dolly_count: 1, duration_days: 7 }, extras, { d: 2 })).toMatchObject({ dollies: 3, totes: 10 });
    expect(priceBooking({ price_cents: 100, tote_count: 10, duration_days: 7 }, extras, {}).dollies).toBe(0);
  });
});
