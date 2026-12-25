import { describe, expect, it } from "vitest";
import { calculateBuild, fitSlopedCeiling } from "@/app/actions/calculator";
import type { UnitConfig } from "@/hooks/configurator/types";
import { generateBuildManifest } from "./buildEngine";
import type { QuoteUnit } from "./buildEngine.types";
import { moduleColumnEdges, splitModuleWidths } from "./module-split";
import { CEILING_CLEARANCE_IN, ceilingAt, ceilingProfile, sectionsLabel, type SlopedWall } from "./sloped-ceiling";
import { expandQuantities, floorIndex, floorLines, levelsOn, parseOnTop, withoutLine } from "./stacked-units";
import { DEFAULT_TOTE_UNIT, applyCeilingSections, setItemQuantity, studioPaintCost, studioSystemSize, studioUnitCount, updateItemExtras, updateToteItem } from "./studio";
import { designFromItems } from "./tote-plans";

const RULES = { use2x4Rails: false, totesDisabled: false, miniEnabled: true };
const RACK = { toteModel: "HDX" as const, hasWheels: false, hasTop: false };
// 10'1" walls, 14'1" peak a little right of the middle
const WALL: SlopedWall = { shape: "peak", widthIn: 125, leftIn: 121, rightIn: 121, peakIn: 169, peakFromLeftIn: 68 };

const line = (over: Partial<UnitConfig> = {}): UnitConfig => ({
  ...DEFAULT_TOTE_UNIT, price: 100, totalW: 107.75, totalH: 117.5, depth: 30, desc: "Standard: 5W × 7H", addons: [], ...over,
});
const base = { cols: 5, rows: 7, stack: [
  { cols: 3, rows: 1, offset: 1, x: 0, widthIn: 65, heightIn: 19 },
  { cols: 1, rows: 1, offset: 2, x: 0, widthIn: 22.75, heightIn: 19 },
] };
const stacked = (over: Partial<UnitConfig> = {}) => applyCeilingSections([line(), line(over)], 1, [base], RULES, "g").items;
const sizes = (items: UnitConfig[]) => items.map((i) => `${i.cols}x${i.rows}${i.onTop ? `@${i.onTop.col}` : ""}`);

describe("fitSlopedCeiling under a peak", () => {
  it.each([{}, { hasTop: true, hasWheels: true }, { use2x4Rails: true }, { orientation: "sideways" as const }, { toteModel: "GM" as const }])(
    "stacks levels on one rack, clear of the ceiling and on its uprights: %o",
    async (over) => {
      const opts = { ...RACK, ...over };
      const res = await fitSlopedCeiling({ ...opts, wall: WALL });
      if (!res.success) throw new Error(res.error);
      expect(res.sections).toHaveLength(1);
      const [rack] = res.sections;
      expect(rack.stack?.length).toBeGreaterThan(0);
      const p = ceilingProfile(WALL);
      if ("error" in p) throw new Error(p.error);
      let top = 0;
      for (const l of [rack, ...rack.stack!]) {
        top += l.heightIn;
        for (const x of [l.x, l.x + l.widthIn]) expect(top + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(ceilingAt(p.points, x) + 1e-6);
      }
      expect(rack.x + rack.widthIn).toBeLessThanOrEqual(WALL.widthIn);
      // The bottom rack is one the calculator builds at that size
      const built = await calculateBuild({
        cols: rack.cols, rows: rack.rows, toteModel: opts.toteModel, addOns: { totes: false, wheels: opts.hasWheels, top: opts.hasTop },
        orientation: "orientation" in opts ? opts.orientation : undefined,
        mode: "manual", installerPricing: { use_2x4_rails: "use2x4Rails" in opts } as never,
      });
      expect(built).toMatchObject({ success: true, cols: rack.cols, rows: rack.rows });
    },
  );

  it("fills this wall the way the plans do", async () => {
    const res = await fitSlopedCeiling({ ...RACK, wall: WALL });
    expect(res.success && sectionsLabel(res.sections)).toBe("5×7 with 3×1 + 1×1 on top");
  });

  it("still uses a row of racks on a wall wider than the widest one", async () => {
    const wall: SlopedWall = { shape: "peak", widthIn: 400, leftIn: 60, rightIn: 60, peakIn: 90 };
    const res = await fitSlopedCeiling({ ...RACK, unitType: "mini", hasTop: true, wall });
    expect(res.success && res.sections.length).toBeGreaterThan(1);
  });
});

describe("module seams", () => {
  it("splits a level where the rack below it splits", () => {
    expect(splitModuleWidths(5)).toEqual([4, 1]);
    expect(splitModuleWidths(3, null, 1)).toEqual([3]);
    expect(splitModuleWidths(3, null, 2)).toEqual([2, 1]);
    expect(splitModuleWidths(6, null, 3)).toEqual([1, 4, 1]);
    expect(splitModuleWidths(3, "sideways", 1)).toEqual([1, 2]);
  });

  it("puts a level's outside width between the uprights it stands on", () => {
    const edges = moduleColumnEdges(9, null, 19.75, 1.5);
    for (let from = 0; from < 9; from++)
      for (let to = from; to < 9; to++) {
        const built = splitModuleWidths(to - from + 1, null, from).reduce((s, c) => s + c * 19.75 + (c + 1) * 1.5, 0);
        expect(edges[to].right - edges[from].left).toBeCloseTo(built);
      }
  });

  it("cuts a stacked level's frames at those seams", () => {
    const unit = { ...line({ cols: 3, rows: 1, onTop: { col: 2, addsIn: 19 } }) } as unknown as QuoteUnit;
    expect(generateBuildManifest([unit]).cut_plan_visuals).toHaveLength(2);
    expect(generateBuildManifest([{ ...unit, onTop: undefined }]).cut_plan_visuals).toHaveLength(1);
  });
});

describe("a stacked rack in the order", () => {
  it("adds each level as its own line, without casters, worktop, end panels or a second delivery fee", () => {
    const items = stacked({ hasWheels: true, hasTop: true, indoorDelivery: true, indoorDeliveryFee: 75, addons: [{ type: "side_panel", target: "left" }] });
    expect(sizes(items)).toEqual(["4x4", "5x7", "3x1@1", "1x1@2"]);
    expect(items.map((i) => i.hasWheels)).toEqual([false, true, false, false]);
    expect(items.map((i) => i.hasTop)).toEqual([false, true, false, false]);
    expect(items.map((i) => i.indoorDeliveryFee)).toEqual([undefined, 75, undefined, undefined]);
    expect(items.map((i) => i.addons.length)).toEqual([0, 1, 0, 0]);
    expect(items[2].desc).toBe("Standard: 3W × 1H (stacked on the rack before it)");
  });

  it("replaces the levels when fitting again, sloped or flat", () => {
    const again = applyCeilingSections(stacked(), 1, [base], RULES, "g2").items;
    expect(sizes(again)).toEqual(["4x4", "5x7", "3x1@1", "1x1@2"]);
    expect(sizes(applyCeilingSections(again, 1, [{ cols: 5, rows: 6 }], RULES, "").items)).toEqual(["4x4", "5x6"]);
  });

  it("counts and measures it as one unit", () => {
    const items = stacked();
    expect(studioUnitCount(items)).toBe(2);
    expect(studioSystemSize(items)).toMatchObject({ widthIn: 215.5, heightIn: 155.5, slots: 16 + 39 });
    expect(floorIndex(items, 3)).toBe(1);
    expect(levelsOn(items, 0)).toEqual([]);
    expect(floorLines(items)).toHaveLength(2);
  });

  it("keeps levels in step with the rack", () => {
    const items = stacked();
    const totes = updateToteItem(items, 1, { hasTotes: true, toteColor: "clear" }, RULES);
    expect(totes.map((i) => i.hasTotes)).toEqual([false, true, true, true]);
    expect(totes[3].desc).toBe("Standard: 1W × 1H (Clear Totes) (stacked on the rack before it)");
    expect(sizes(updateToteItem(items, 1, { hasWheels: true }, RULES))).toHaveLength(4);
    expect(sizes(updateToteItem(items, 1, { rows: 6 }, RULES))).toEqual(["4x4", "5x6"]);
    expect(setItemQuantity(items, 1, 2).map((i) => i.quantity)).toEqual([undefined, 2, 2, 2]);
    expect(sizes(expandQuantities(setItemQuantity(items, 1, 2)))).toEqual(["4x4", "5x7", "3x1@1", "1x1@2", "5x7", "3x1@1", "1x1@2"]);
    expect(sizes(withoutLine(items, 1))).toEqual(["4x4"]);
    expect(sizes(withoutLine(items, 0))).toEqual(["5x7", "3x1@1", "1x1@2"]);
  });

  it("charges paint once", () => {
    const items = updateItemExtras(stacked(), 1, { paintFrameColor: "black" as never });
    expect(items.map((i) => !!i.paintFrameColor)).toEqual([false, true, true, true]);
    expect(items.map((i) => studioPaintCost(i, { frame: 50, doorsPanels: 20 }))).toEqual([0, 50, 0, 0]);
  });

  it("turns into one peaked rack in the DIY plans", () => {
    const { design, covered, skipped } = designFromItems(stacked());
    expect([covered, skipped]).toEqual([4, 0]);
    expect(design?.units).toHaveLength(2);
    expect(design?.units[1].stack).toEqual([{ cols: 3, rows: 1, offset: 1 }, { cols: 1, rows: 1, offset: 2 }]);
  });

  it("reads saved stacking and drops anything malformed", () => {
    expect(parseOnTop({ col: 1, addsIn: 19 })).toEqual({ col: 1, addsIn: 19 });
    for (const bad of [null, 3, { col: -1, addsIn: 19 }, { col: 1.5, addsIn: 19 }, { col: 1 }, { col: 1, addsIn: NaN }]) expect(parseOnTop(bad)).toBeUndefined();
  });
});
