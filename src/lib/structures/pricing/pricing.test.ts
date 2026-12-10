// Takeoff and pricing for the golden sheds (presets.ts: 8×10, 10×12, 12×16
// gable, 6/12, 12" eaves, 6" rakes, 2×6 rafters at 16", 7/16" OSB,
// architectural shingles). Hand counts are worked in the comments.

import { describe, expect, it, vi } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { panelColumns, takeoff, tileRect } from "@/lib/structures/pricing/takeoff";
import { BASELINE_PRICES } from "@/lib/structures/pricing/home-depot-baseline";
import { baselineBook, priceTakeoff, withLocalPrices } from "@/lib/structures/pricing/pricing";
import type { StructureSpec } from "@/lib/structures/spec";

vi.mock("server-only", () => ({}));

const run = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  return { f, t: takeoff(spec, f, buildSurfaces(spec, f)) };
};
const qty = (t: ReturnType<typeof takeoff>, key: string) => t.lines.filter((l) => l.key === key).reduce((s, l) => s + l.qty, 0);

describe("golden sheds: hand-checked takeoff", () => {
  // Roof per side: slope S = (W/2 + 12) / cos(atan 6/12) = (W/2 + 12) × 1.118034; along the ridge R = D + 2 × 6
  //   8×10:  S = 60 × 1.118034 = 67.08",  R = 132"; area 2SR = 122.98 sq ft; eaves + rakes 2R + 4S = 532.3" = 44.4 ft
  //   10×12: S = 72 × 1.118034 = 80.50",  R = 156"; area 174.4 sq ft; 2R + 4S = 634.0" = 52.8 ft
  //   12×16: S = 84 × 1.118034 = 93.91",  R = 204"; area 266.1 sq ft; 2R + 4S = 783.7" = 65.3 ft
  const hand = {
    "shed-8x10": {
      shingles: 4, // 122.98 / 32.8 = 3.75
      drip: 5, // 44.4 ft / 10
      // 132 × 67.08 a side: 96×48, 96×19.08, 36×48, 36×19.08. Two full; both 96×19.08 on one sheet;
      // both 36×48 on one; one 36×19.08 in that sheet's 24×48 offcut (turned), the other on a fifth
      osb: 5,
      // Joists along x, sheets across them: 120 × 96 → two full + two 24×48 from one sheet
      subfloor: 3,
      // 18 rafters + 4 fly rafters at 69" take a 2×6×8 each (two don't fit); ladder blocks fill the offcuts
      rafterBoards: 22,
      // 10d: 6 a rafter (items 6 + 7) × 18 + 6 a collar tie (item 5) × 2
      nails10d: 18 * 6 + 2 * 6,
    },
    "shed-10x12": {
      shingles: 6, // 174.4 / 32.8 = 5.32
      drip: 6, // 52.8 ft
      osb: 8,
      // 144 × 120: 96×48 ×2, 96×24, 48×48 ×2, 48×24 → 2 + 1 + (48×48 + 48×24) + 48×48 = 4 (with the 1/8" fit gap)
      subfloor: 4,
      rafterBoards: 24, // 20 rafters + 4 fly at 82.4"
      nails10d: 20 * 6 + 2 * 6,
    },
    "shed-12x16": {
      shingles: 9, // 266.1 / 32.8 = 8.11
      drip: 7, // 65.3 ft
      // 204 × 93.91 a side: 96×48 ×2, 96×45.91 ×2, 12×48, 12×45.91 → 4 + 4 + all four 12" strips on one = 9
      osb: 9,
      subfloor: 6, // 192 × 144: six full sheets
      rafterBoards: 26, // 26 rafters at 95.8" on 2×6×8 (fly rafters and blocks go to 10 ft boards)
      nails10d: 26 * 6 + 3 * 6,
    },
  } as const;

  for (const [id, h] of Object.entries(hand)) {
    it(`${id}`, () => {
      const spec = PRESETS[id as keyof typeof PRESETS];
      const { f, t } = run(spec);
      expect(qty(t, "shingles-architectural")).toBe(h.shingles);
      expect(qty(t, "drip-edge-10")).toBe(h.drip);
      expect(qty(t, "shingles-starter")).toBe(1);
      expect(qty(t, "shingles-ridge-cap")).toBe(1);
      expect(qty(t, "underlayment-synthetic")).toBe(1);
      expect(qty(t, "osb-7/16")).toBe(h.osb);
      expect(qty(t, "ply-23/32-tg")).toBe(h.subfloor);
      expect(t.lines.find((l) => l.key === "2x6-8" && l.group === "roof")?.qty).toBe(h.rafterBoards);
      // Precut studs are bought one for one
      expect(qty(t, "stud-92-5/8")).toBe(f.members.filter((m) => m.stock === "stud-92-5/8").length);
      // 4 roofing nails a shingle, 20 shingles a bundle
      expect(t.lines.find((l) => l.key === "nail-roofing")?.detail).toContain(`${(h.shingles * 80).toLocaleString("en-US")} nails`);
      expect(t.lines.find((l) => l.key === "nail-10d-common")?.detail).toContain(`${h.nails10d} nails`);
      // Every door and window is listed for MIDCO, unpriced
      expect(t.lines.filter((l) => l.group === "doors").length).toBe(spec.openings.length);
      expect(t.lines.filter((l) => l.group === "doors").every((l) => !l.priceable)).toBe(true);
      expect(t.tooLong).toEqual([]);
    });
  }

  it("never buys fewer sheets than the area needs", () => {
    for (const spec of Object.values(PRESETS)) {
      const { t } = run(spec);
      const sqft = (key: string) => Number(t.lines.find((l) => l.key === key)?.detail.match(/(\d+) sq ft/)?.[1]);
      expect(qty(t, "osb-7/16") * 32).toBeGreaterThanOrEqual(sqft("osb-7/16"));
      expect(qty(t, "siding-t1-11") * 32).toBeGreaterThanOrEqual(sqft("siding-t1-11"));
    }
  });

  it("every priced line has a price in the baseline list", () => {
    const keys = new Set(BASELINE_PRICES.map((p) => p.key));
    for (const spec of Object.values(PRESETS)) {
      for (const l of run(spec).t.lines.filter((l) => l.priceable)) expect(keys.has(l.key), l.key).toBe(true);
    }
  });
});

describe("sheet layouts", () => {
  it("tiles a rectangle from one corner", () => {
    expect(tileRect(120, 96)).toEqual([
      { length: 96, width: 48 },
      { length: 96, width: 48 },
      { length: 24, width: 48 },
      { length: 24, width: 48 },
    ]);
  });

  it("stands panels up a wall, with a strip over the top of each 8 ft panel", () => {
    const wall: [number, number][] = [
      [0, 0],
      [120, 0],
      [120, 103.25],
      [0, 103.25],
    ];
    expect(panelColumns(wall)).toEqual([
      { length: 96, width: 48 },
      { length: 7.25, width: 48 },
      { length: 96, width: 48 },
      { length: 7.25, width: 48 },
      { length: 96, width: 24 },
      { length: 7.25, width: 24 },
    ]);
  });

  it("cuts gable panels to the roof line and skips columns inside an opening", () => {
    // 96" gable end: eaves at 100", peak at 124"
    const gable: [number, number][] = [
      [0, 0],
      [96, 0],
      [96, 100],
      [48, 124],
      [0, 100],
    ];
    expect(panelColumns(gable).map((p) => p.length)).toEqual([96, 28, 96, 28]);
    // A 50"-wide opening from 0 to 80" takes the whole first column below 80"
    const door = [
      [-1, 0],
      [49, 0],
      [49, 80],
      [-1, 80],
    ] as [number, number][];
    expect(panelColumns(gable, [door]).slice(0, 1)).toEqual([{ length: 124 - 80 - 0, width: 48 }]);
  });
});

describe("pricing", () => {
  const { t } = run(PRESETS["shed-10x12"]);

  it("totals the priced lines at the baseline and leaves MIDCO units out", () => {
    const priced = priceTakeoff(t.lines, baselineBook());
    const sum = priced.lines.reduce((s, l) => s + (l.total ?? 0), 0);
    expect(priced.total).toBeCloseTo(sum, 2);
    const osb = priced.lines.find((l) => l.key === "osb-7/16")!;
    expect(osb.total).toBeCloseTo(8 * 12.58, 2);
    expect(priced.unpriced.map((l) => l.key)).toEqual(expect.arrayContaining(["midco:door", "midco:window-right", "nail-siding"]));
    expect(priced.localCount).toBe(0);
  });

  it("uses a ZIP's price where found and the baseline elsewhere", () => {
    const book = withLocalPrices({
      source: { store: "Home Depot", zip: "30303", date: "2026-12-07", how: "search" },
      items: [
        { key: "osb-7/16", name: "OSB", price: 14, unit: "sheet", checked: "listing" },
        { key: "not-a-key", name: "?", price: 1, unit: "each", checked: "listing" },
      ],
    });
    const priced = priceTakeoff(t.lines, book);
    expect(priced.lines.find((l) => l.key === "osb-7/16")?.total).toBe(112);
    expect(priced.lines.find((l) => l.key === "osb-7/16")?.item?.from).toBe("local");
    expect(priced.lines.find((l) => l.key === "stud-92-5/8")?.item?.from).toBe("baseline");
    expect(priced.localCount).toBe(1);
    expect(book.items["not-a-key"]).toBeUndefined();
  });

  it("leaves the Lowe's row out of the Home Depot list", () => {
    expect(BASELINE_PRICES.some((p) => p.key === "pt-2x8-14")).toBe(false);
    expect(BASELINE_PRICES.every((p) => !p.url || p.url.includes("homedepot.com"))).toBe(true);
  });
});

describe("ZIP lookup answers", async () => {
  const { checkAnswer, parseAnswer } = await import("@/lib/structures/pricing/lookup.server");
  const asked = new Set(["2x4-8", "osb-7/16"]);
  const url = "https://www.homedepot.com/p/x/312528776";

  it("reads a JSON array out of a reply, prices as numbers or '$' strings", () => {
    const text = 'Here you go:\n```json\n[{"key":"2x4-8","price":"$3.78","product":"Stud","url":"' + url + '"}]\n```';
    expect(parseAnswer(text)).toEqual([{ key: "2x4-8", price: 3.78, product: "Stud", url }]);
    expect(parseAnswer("no prices found")).toEqual([]);
  });

  it("keeps only Home Depot pages for asked keys at a believable price", () => {
    expect(checkAnswer({ key: "2x4-8", price: 3.98, product: "Stud", url }, asked)?.price).toBe(3.98);
    expect(checkAnswer({ key: "2x4-8", price: 3.98, product: "Stud", url: "https://www.lowes.com/pd/x" }, asked)).toBeNull();
    expect(checkAnswer({ key: "2x4-8", price: 3.98, product: "Stud", url: "https://homedepot.com.evil.example/p" }, asked)).toBeNull();
    expect(checkAnswer({ key: "2x4-10", price: 7, product: "Board", url }, asked)).toBeNull();
    // Baseline $3.78: a 50-pack or a misread page is dropped
    expect(checkAnswer({ key: "2x4-8", price: 189, product: "Stud 50-pack", url }, asked)).toBeNull();
    expect(checkAnswer({ key: "2x4-8", price: 0.5, product: "Stud", url }, asked)).toBeNull();
  });
});

describe("installer prices", () => {
  it("win over the store price for that item only, without the store's link", async () => {
    const { baselineBook, withInstallerPrices, priceTakeoff, withLocalPrices } = await import("@/lib/structures/pricing/pricing");
    const local = withLocalPrices({ source: { store: "Home Depot", zip: "30301", date: "2026-12-09", how: "search" }, items: [{ key: "osb-7/16", name: "OSB", price: 20, unit: "sheet", checked: "listing" }] });
    const book = withInstallerPrices(local, { "2x4-8": 3.333, "not-a-key": 5, "osb-7/16": 0 });
    expect(book.installer).toBe(true);
    expect(book.items["2x4-8"]).toMatchObject({ price: 3.33, from: "installer" });
    expect(book.items["2x4-8"].url).toBeUndefined();
    expect(book.items["not-a-key"]).toBeUndefined();
    // A zero isn't a price: the ZIP price stays
    expect(book.items["osb-7/16"]).toMatchObject({ price: 20, from: "local" });
    const priced = priceTakeoff(
      [
        { key: "2x4-8", group: "walls", label: "2x4", qty: 10, unit: "board", detail: "", priceable: true },
        { key: "osb-7/16", group: "walls", label: "OSB", qty: 2, unit: "sheet", detail: "", priceable: true },
      ],
      book,
    );
    expect(priced.total).toBe(73.3);
    expect(priced.installerCount).toBe(1);
    expect(priced.localCount).toBe(1);
    expect(withInstallerPrices(baselineBook(), {})).toEqual(baselineBook());
  });
});

describe("area price refresh", async () => {
  const { isDue, areaOf } = await import("@/lib/structures/pricing/lookup.server");
  const now = Date.parse("2026-12-10T12:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const DAY = 24 * 60 * 60 * 1000;

  it("searches an item again only when its answer is old enough", () => {
    expect(areaOf("68137")).toBe("681");
    expect(isDue(undefined, now)).toBe(true);
    expect(isDue({ status: "found", checked_at: ago(29 * DAY) }, now)).toBe(false);
    expect(isDue({ status: "found", checked_at: ago(31 * DAY) }, now)).toBe(true);
    expect(isDue({ status: "missing", checked_at: ago(6 * DAY) }, now)).toBe(false);
    expect(isDue({ status: "missing", checked_at: ago(8 * DAY) }, now)).toBe(true);
    expect(isDue({ status: "failed", checked_at: ago(30 * 60 * 1000) }, now)).toBe(false);
    expect(isDue({ status: "failed", checked_at: ago(2 * 60 * 60 * 1000) }, now)).toBe(true);
    expect(isDue({ status: "pending", checked_at: ago(60 * 1000) }, now)).toBe(false);
    // A lookup cut off mid-search isn't retried for 6 hours
    expect(isDue({ status: "pending", checked_at: ago(5 * 60 * 60 * 1000) }, now)).toBe(false);
    expect(isDue({ status: "pending", checked_at: ago(7 * 60 * 60 * 1000) }, now)).toBe(true);
  });
});
