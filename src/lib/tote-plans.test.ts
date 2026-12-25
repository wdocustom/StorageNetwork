import { describe, expect, it } from "vitest";
import {
  TOTE_PLAN_TIERS,
  TOTE_PLAN_UPGRADE_PRICE,
  collapsedPresetName,
  decodeTotePlanDesign,
  designFromItems,
  designFromSearchParams,
  designLayout,
  designModules,
  encodeTotePlanDesign,
  fitTotePlanToSlope,
  fitTotePlanToWall,
  replacePlanUnits,
  formatModuleNames,
  formatPlanPrice,
  isTotePlanTier,
  parseTotePlanDesign,
  splitHeight,
  splitWidth,
  totePlanDesignHref,
  totePlanName,
  unitOuterSize,
} from "./tote-plans";
import { CEILING_CLEARANCE_IN, ceilingAt, ceilingProfile, type SlopedWall } from "./sloped-ceiling";

const unit = { cols: 4, rows: 4, toteType: "HDX", hasWheels: true, hasTop: true } as const;

describe("sideways units", () => {
  const side = { ...unit, sideways: true } as const;

  it("accepts sideways from the designer or an installer quote's orientation", () => {
    expect(parseTotePlanDesign({ units: [{ ...unit, orientation: "sideways" }] })).toEqual({ units: [side] });
    expect(parseTotePlanDesign({ units: [side] })).toEqual({ units: [side] });
    // standard units carry no flag, so old designs encode exactly as before
    expect(parseTotePlanDesign({ units: [{ ...unit, sideways: false }] })).toEqual({ units: [unit] });
  });

  it("round-trips through the compact form with an s suffix", () => {
    const design = { units: [unit, side] };
    expect(encodeTotePlanDesign(design)).toBe("H4x4wt.H4x4wts");
    expect(decodeTotePlanDesign("H4x4wt.H4x4wts")).toEqual(design);
    expect(decodeTotePlanDesign("H4x4wt")).toEqual({ units: [unit] });
  });

  it("splits into modules at most 2 wide so plates still fit an 8' board", () => {
    expect(splitWidth(5, true)).toEqual([2, 2, 1]);
    expect(splitWidth(5)).toEqual([4, 1]);
    const { modules, types } = designModules({ units: [side] });
    expect(modules.map((m) => m.name)).toEqual(["A1", "A2"]);
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({ cols: 2, rows: 4, sideways: true });
  });

  it("is 30-1/4\" per bay and 20\" deep", () => {
    expect(unitOuterSize({ ...side, cols: 2, hasWheels: false })).toMatchObject({ widthIn: 2 * 30.25 + 3 * 1.5, depthIn: 20 });
    expect(unitOuterSize({ ...unit, cols: 2, hasWheels: false })).toMatchObject({ widthIn: 2 * 21 + 3 * 1.5, depthIn: 30 });
    expect(totePlanName({ units: [side] })).toBe("4×4 Sideways Tote Organizer");
  });

  it("fits fewer, wider bays to a wall", () => {
    expect(fitTotePlanToWall(100, 80, { toteType: "HDX", hasWheels: false, sideways: true })?.cols).toBe(3);
    expect(fitTotePlanToWall(100, 80, { toteType: "HDX", hasWheels: false })?.cols).toBe(4);
  });

  it("doesn't keep a bestseller tag once turned sideways", () => {
    const ij = decodeTotePlanDesign("H2x4t_ij.H2x2t_ij.H2x4t_ij")!;
    expect(ij.units.every((u) => u.bestseller === "indiana-joe")).toBe(true);
    const turned = parseTotePlanDesign({ units: ij.units.map((u) => ({ ...u, sideways: true })) })!;
    expect(turned.units.some((u) => u.bestseller)).toBe(false);
  });
});

describe("parseTotePlanDesign", () => {
  it("accepts a design and keeps only the fields plans need", () => {
    expect(
      parseTotePlanDesign({ units: [{ ...unit, unitType: "standard", orientation: "standard", totalW: 86.5 }], name: "Shop Wall" }),
    ).toEqual({ units: [unit], name: "Shop Wall" });
  });

  it("reads a legacy single-unit config (purchases before multi-unit plans)", () => {
    expect(parseTotePlanDesign({ ...unit, unitType: "standard" })).toEqual({ units: [unit] });
  });

  it("rejects the whole design if any unit can't be modeled", () => {
    expect(parseTotePlanDesign({ units: [unit, { ...unit, unitType: "mini" }] })).toBeNull();
    expect(parseTotePlanDesign({ units: [{ ...unit, cols: 25 }] })).toBeNull();
    expect(parseTotePlanDesign({ units: [{ ...unit, rows: 11 }] })).toBeNull();
    expect(parseTotePlanDesign({ units: [{ ...unit, cols: 2.5 }] })).toBeNull();
    expect(parseTotePlanDesign({ units: [{ ...unit, toteType: "Sterilite" }] })).toBeNull();
    expect(parseTotePlanDesign({ units: Array(9).fill(unit) })).toBeNull();
    expect(parseTotePlanDesign({ units: [] })).toBeNull();
    expect(parseTotePlanDesign(null)).toBeNull();
  });

  it("allows big walls — any size the designer allows", () => {
    expect(parseTotePlanDesign({ units: [{ ...unit, cols: 24, rows: 10 }] })).not.toBeNull();
  });

  it("strips markup from names", () => {
    expect(parseTotePlanDesign({ units: [unit], name: "<b>Indiana Joe</b>" })?.name).toBe("bIndiana Joeb");
  });
});

describe("compact encoding", () => {
  it("round-trips through URLs and Stripe metadata", () => {
    const design = parseTotePlanDesign({
      units: [unit, { cols: 2, rows: 2, toteType: "GM", hasWheels: false, hasTop: false }],
    })!;
    const code = encodeTotePlanDesign(design);
    expect(code).toBe("H4x4wt.G2x2");
    expect(decodeTotePlanDesign(code)).toEqual(design);
  });

  it("keeps eight big units well under Stripe's 500-character metadata limit", () => {
    expect(encodeTotePlanDesign({ units: Array(8).fill({ ...unit, cols: 24, rows: 10 }) }).length).toBeLessThan(100);
  });

  it("rejects junk", () => {
    expect(decodeTotePlanDesign("H4x4q")).toBeNull();
    expect(decodeTotePlanDesign("X4x4")).toBeNull();
    expect(decodeTotePlanDesign("H0x4")).toBeNull();
    expect(decodeTotePlanDesign("")).toBeNull();
  });

  it("reads ?design= and legacy ?config= links", () => {
    const params = (o: Record<string, string>) => new URLSearchParams(o);
    expect(designFromSearchParams(params({ design: "H2x4t", name: "Long Ranger" }))).toEqual({
      units: [{ cols: 2, rows: 4, toteType: "HDX", hasWheels: false, hasTop: true }],
      name: "Long Ranger",
    });
    expect(designFromSearchParams(params({ config: JSON.stringify(unit) }))).toEqual({ units: [unit] });
    expect(designFromSearchParams(params({}))).toBeNull();
  });

  it("builds pre-filled designer links", () => {
    expect(totePlanDesignHref({ units: [unit], name: "Shop Wall" }, "quote_email")).toBe(
      "/plans/tote-racks?design=H4x4wt&name=Shop+Wall&utm_source=quote_email",
    );
  });
});

describe("modules — must match the build engine's split", () => {
  it("splits width into 4s and height into 6s", () => {
    expect(splitWidth(4)).toEqual([4]);
    expect(splitWidth(6)).toEqual([4, 2]);
    expect(splitWidth(9)).toEqual([4, 4, 1]);
    expect(splitHeight(6)).toEqual([6]);
    expect(splitHeight(10)).toEqual([6, 4]);
  });

  it("groups identical modules into lettered types (Indiana Joe)", () => {
    const { modules, types } = designModules(decodeTotePlanDesign("H2x4t.H2x2t.H2x4t")!);
    expect(types.map((t) => [t.letter, `${t.cols}x${t.rows}`, t.count, t.hasTop])).toEqual([
      ["A", "2x4", 2, true],
      ["B", "2x2", 1, true],
    ]);
    expect(modules.map((m) => m.type)).toEqual(["A", "B", "A"]);
  });

  it("names units A, B, C and labels each type by the modules it covers (Indiana Joe)", () => {
    const { modules, types } = designModules(decodeTotePlanDesign("H2x4t.H2x2t.H2x4t")!);
    expect(modules.map((m) => m.name)).toEqual(["A", "B", "C"]);
    expect(types.map((t) => t.label)).toEqual(["A, C", "B"]);
  });

  it("numbers a multi-module unit's modules in build order (bottom tier first, left to right)", () => {
    const { modules, types } = designModules(decodeTotePlanDesign("H4x4.H6x8wt")!);
    expect(modules.map((m) => [m.name, m.key])).toEqual([
      ["A", "0-0-0"],
      ["B1", "1-0-0"],
      ["B2", "1-1-0"],
      ["B3", "1-0-1"],
      ["B4", "1-1-1"],
    ]);
    expect(designLayout(decodeTotePlanDesign("H4x4.H6x8wt")!).modules.map((m) => m.name)).toEqual(["A", "B1", "B2", "B3", "B4"]);
    expect(types.map((t) => t.label)).toEqual(["A", "B1", "B2", "B3", "B4"]);
  });

  it("collapses consecutive module names", () => {
    expect(formatModuleNames(["A1", "A2", "A3", "C1"])).toEqual("A1–A3, C1");
    expect(formatModuleNames(["A1", "A2"])).toEqual("A1, A2");
    expect(formatModuleNames(["A", "C", "D"])).toEqual("A, C, D");
    expect(formatModuleNames(["B2", "B4"])).toEqual("B2, B4");
  });

  it("moves casters and the top to the unit when it's wider than one module", () => {
    const { modules } = designModules(decodeTotePlanDesign("H6x8wt")!);
    expect(modules.map((m) => [m.key, m.cols, m.rows, m.hasWheels, m.hasTop])).toEqual([
      ["0-0-0", 4, 6, false, false],
      ["0-1-0", 2, 6, false, false],
      ["0-0-1", 4, 2, false, false],
      ["0-1-1", 2, 2, false, false],
    ]);
  });

  it("keeps casters on the bottom module of a one-module-wide stacked unit", () => {
    const { modules } = designModules(decodeTotePlanDesign("H4x8w")!);
    expect(modules.map((m) => [m.key, m.hasWheels])).toEqual([
      ["0-0-0", true],
      ["0-0-1", false],
    ]);
  });
});

describe("geometry — 2×4-rail construction", () => {
  it("uses 21-inch bays for either tote brand and 2×4-rail upright heights", () => {
    // 4 × 21 + 5 × 1-1/2 = 91-1/2; upright: top rail 61 + 2-1/2 = 63-1/2, + plates 3, + casters 2-3/4
    expect(unitOuterSize(unit)).toEqual({ widthIn: 91.5, heightIn: 69.25, depthIn: 30 });
    expect(unitOuterSize({ ...unit, toteType: "GM" })).toEqual(unitOuterSize(unit));
  });

  it("uses a full uncut 8' stud as the upright at 6 high", () => {
    expect(unitOuterSize({ ...unit, rows: 6, hasWheels: false }).heightIn).toBe(99);
  });

  it("adds an upright at every module seam and plates for every tier", () => {
    // 6 wide = 4-wide (91.5) + 2-wide (46.5); 8 tall = 6-tier (99) + 2-tier (29 + 2-1/2 + 3)
    expect(unitOuterSize({ ...unit, cols: 6, rows: 8, hasWheels: false })).toEqual({
      widthIn: 138,
      heightIn: 133.5,
      depthIn: 30,
    });
  });

  it("fits a 150 x 104 inch wall with a 6×6", () => {
    expect(fitTotePlanToWall(150, 104, { toteType: "HDX", hasWheels: false })).toEqual({ cols: 6, rows: 6 });
  });

  it("picks the largest grid that fits, capped at plan limits", () => {
    expect(fitTotePlanToWall(91.5, 69.25, { toteType: "HDX", hasWheels: true })).toEqual({ cols: 4, rows: 4 });
    expect(fitTotePlanToWall(91, 69, { toteType: "HDX", hasWheels: true })).toEqual({ cols: 3, rows: 3 });
    expect(fitTotePlanToWall(9999, 9999, { toteType: "GM", hasWheels: false })).toEqual({ cols: 24, rows: 10 });
    expect(fitTotePlanToWall(15, 100, { toteType: "HDX", hasWheels: false })).toBeNull();
    expect(fitTotePlanToWall(NaN, 100, { toteType: "HDX", hasWheels: false })).toBeNull();
  });

  it("lays units side by side and stacks tiers from the floor", () => {
    const layout = designLayout(decodeTotePlanDesign("H4x4w.H6x8")!, 8);
    expect(layout.units.map((u) => [u.x, u.w])).toEqual([
      [0, 91.5],
      [99.5, 138],
    ]);
    const upper = layout.modules.find((m) => m.key === "1-0-1")!;
    expect(upper.y).toBe(99);
    expect(layout.modules.find((m) => m.key === "0-0-0")!.y).toBe(2.75); // on casters
  });
});

describe("designFromItems — designer carts and saved quotes", () => {
  it("breaks a designer bestseller into its sub-units and keeps its name", () => {
    const { design, covered, skipped } = designFromItems(
      [
        {
          toteType: "HDX",
          unitType: "standard",
          orientation: "standard",
          desc: "Indiana Joe (2x4 + 2x2 + 2x4)",
          presetUnits: [
            { cols: 2, rows: 4, hasTop: true, hasWheels: false },
            { cols: 2, rows: 2, hasTop: true, hasWheels: false },
            { cols: 2, rows: 4, hasTop: true, hasWheels: false },
          ],
        },
      ],
      "Indiana Joe",
    );
    expect(encodeTotePlanDesign(design!)).toBe("H2x4t_ij.H2x2t_ij.H2x4t_ij");
    expect(design!.name).toBe("Indiana Joe");
    expect([covered, skipped]).toEqual([1, 0]);
  });

  it("rebuilds a bestseller the installer dashboard collapsed into one quote line", () => {
    // Saved as the FIRST sub-unit's size — must not become a single 1×4 plan
    const { design } = designFromItems([
      {
        cols: 1,
        rows: 4,
        toteType: "HDX",
        unitType: "standard",
        orientation: "standard",
        hasWheels: false,
        hasTop: true,
        desc: "The Gass Station (1×4 + 4×2 + 1×4 — 16 slots, Totes, Top)",
      },
    ]);
    expect(encodeTotePlanDesign(design!)).toBe("H1x4t_gs.H4x2t_gs.H1x4t_gs");
  });

  it("skips a collapsed bestseller it can't identify rather than guess", () => {
    const { design, skipped } = designFromItems([
      { cols: 2, rows: 4, toteType: "HDX", desc: "Mystery Build (2×4 + 3×3 — 17 slots, Totes)" },
    ]);
    expect(design).toBeNull();
    expect(skipped).toBe(1);
  });

  it("repeats a unit by quantity and skips non-tote items", () => {
    const { design, covered, skipped } = designFromItems([
      { cols: 3, rows: 3, toteType: "GM", hasWheels: true, hasTop: false, quantity: 2 },
      { shelvingConfigId: "shelf-48" },
      { chairConfig: { finish: "natural" } },
      { cols: 4, rows: 3, toteType: "HDX", unitType: "mini" },
    ]);
    expect(encodeTotePlanDesign(design!)).toBe("G3x3w.G3x3w");
    expect([covered, skipped]).toEqual([1, 3]);
  });

  it("returns no design when nothing is plannable", () => {
    expect(designFromItems([{ shelvingConfigId: "x" }]).design).toBeNull();
    expect(designFromItems([]).design).toBeNull();
  });

  it("recognizes collapsed bestseller descriptions only", () => {
    expect(collapsedPresetName("Indiana Joe (2×4 + 2×2 + 2×4 — 20 slots, Totes, Top)")).toBe("Indiana Joe");
    expect(collapsedPresetName("Track Norris (4×2 — 8 slots, Totes, Top)")).toBe("Track Norris");
    expect(collapsedPresetName("Standard: 4W × 4H")).toBeNull();
    expect(collapsedPresetName("Indiana Joe (2x4 + 2x2 + 2x4)")).toBeNull();
    expect(collapsedPresetName(undefined)).toBeNull();
  });
});

describe("naming and tiers", () => {
  it("names designs", () => {
    expect(totePlanName({ units: [unit] })).toBe("4×4 Tote Organizer");
    expect(totePlanName({ units: [unit, unit] })).toBe("2-Unit Tote Organizer System");
    expect(totePlanName({ units: [unit], name: "Long Ranger" })).toBe("Long Ranger");
  });

  it("prices the upgrade as the difference between tiers", () => {
    expect(TOTE_PLAN_UPGRADE_PRICE).toBe(TOTE_PLAN_TIERS.interactive.price - TOTE_PLAN_TIERS.pdf.price);
    expect(formatPlanPrice(TOTE_PLAN_UPGRADE_PRICE)).toBe("$10");
    expect(isTotePlanTier("pdf")).toBe(true);
    expect(isTotePlanTier("pro")).toBe(false);
  });
});

describe("casters", () => {
  const rolling = (cols: number) => ({ cols, rows: 4, toteType: "HDX" as const, hasWheels: true, hasTop: false });

  it("puts 4 on units up to 4 wide, 6 over 8', and a pair per further 48 inches", async () => {
    const { casterPairCount } = await import("./tote-plans");
    expect([1, 2, 3, 4].map((c) => casterPairCount(rolling(c)) * 2)).toEqual([4, 4, 4, 4]);
    expect(casterPairCount(rolling(5)) * 2).toBe(6); // 115-1/2"
    expect(casterPairCount(rolling(6)) * 2).toBe(6); // 138"
    expect(casterPairCount(rolling(8)) * 2).toBe(8); // 183"
    expect(casterPairCount(rolling(12)) * 2).toBe(12); // 274-1/2"
  });

  it("puts every caster pair under an upright, both ends included", async () => {
    const { casterPositions, unitUprightXs } = await import("./tote-plans");
    for (const cols of [2, 4, 5, 6, 9, 16]) {
      const pos = casterPositions(rolling(cols));
      const xs = unitUprightXs(rolling(cols));
      expect(pos.every((p) => xs.includes(p))).toBe(true);
      expect(pos[0]).toBe(xs[0]);
      expect(pos[pos.length - 1]).toBe(xs[xs.length - 1]);
      expect(new Set(pos).size).toBe(pos.length);
    }
    expect(casterPositions({ ...rolling(6), hasWheels: false })).toEqual([]);
  });
});


describe("offer pricing", () => {
  it("prices the $3 retention offer at $16, old $5 links at $14; anything else pays $19", async () => {
    const { totePlanOfferPrice, TOTE_PLAN_EXIT_OFFER, TOTE_PLAN_ALL_ACCESS } = await import("./tote-plans");
    expect(TOTE_PLAN_EXIT_OFFER.code).toBe("save3");
    expect(totePlanOfferPrice("save3")).toBe(1600);
    expect(totePlanOfferPrice("save5")).toBe(1400); // links already sent keep their $5 off
    expect(totePlanOfferPrice("save3inv")).toBe(1600); // last chance: $3 off + Smart Inventory
    expect(totePlanOfferPrice("SAVE5")).toBe(TOTE_PLAN_ALL_ACCESS.price);
    expect(totePlanOfferPrice("friday")).toBe(TOTE_PLAN_ALL_ACCESS.price); // promo codes are priced after the email check
    expect(totePlanOfferPrice("toString")).toBe(TOTE_PLAN_ALL_ACCESS.price);
    expect(totePlanOfferPrice("free")).toBe(TOTE_PLAN_ALL_ACCESS.price);
    expect(totePlanOfferPrice(undefined)).toBe(TOTE_PLAN_ALL_ACCESS.price);
    expect(totePlanOfferPrice(1400)).toBe(TOTE_PLAN_ALL_ACCESS.price);
  });

  it("knows retention codes and normalizes promo codes", async () => {
    const { isRetentionOffer, normalizePromoCode, offerOffLabel } = await import("./tote-plans");
    expect(isRetentionOffer("save3")).toBe(true);
    expect(isRetentionOffer("save5")).toBe(true);
    expect(isRetentionOffer("save3inv")).toBe(true);
    expect(isRetentionOffer("friday")).toBe(false);
    expect(isRetentionOffer("constructor")).toBe(false);
    expect(normalizePromoCode("  Friday ")).toBe("friday");
    expect(normalizePromoCode(5)).toBe("");
    expect(offerOffLabel(1600)).toBe("$3 off");
    expect(offerOffLabel(1400)).toBe("$5 off");
    const { offerIncludesInventory } = await import("./tote-plans");
    expect(offerIncludesInventory("save3inv")).toBe(true);
    expect(offerIncludesInventory("save3")).toBe(false);
    expect(offerIncludesInventory("friday")).toBe(false);
  });
});

describe("sideways bays follow the tote brand (2×4 rails)", () => {
  it("sizes HDX-size sideways units for 30-1/4\" bays and Greenmade-size for 32\"", async () => {
    const { bayOpeningIn, moduleWidthIn, unitOuterSize } = await import("./tote-plans");
    expect(bayOpeningIn(true, false, "HDX")).toBe(30.25);
    expect(bayOpeningIn(true, false, "GM")).toBe(32);
    expect(moduleWidthIn(2, true, false, "GM")).toBe(68.5);
    const base = { cols: 2, rows: 3, hasWheels: false, hasTop: false, sideways: true } as const;
    expect(unitOuterSize({ ...base, toteType: "HDX" }).widthIn).toBe(65);
    expect(unitOuterSize({ ...base, toteType: "GM" }).widthIn).toBe(68.5);
  });

  it("keeps the universal 21\" upright bay for both brands", async () => {
    const { bayOpeningIn } = await import("./tote-plans");
    expect(bayOpeningIn(false, false, "HDX")).toBe(21);
    expect(bayOpeningIn(false, false, "GM")).toBe(21);
  });
});


describe("the final offer (after the $3-off offer is turned down)", () => {
  it("is $16 with the Ladder Building Jig plans free, and honored like any retention offer", async () => {
    const t = await import("./tote-plans");
    expect(t.TOTE_PLAN_FINAL_OFFER.code).toBe("final3jig");
    expect(t.totePlanOfferPrice("final3jig")).toBe(1600);
    expect(t.offerIncludesLadderJig("final3jig")).toBe(true);
    expect(t.offerIncludesInventory("final3jig")).toBe(false);
    expect(t.isRetentionOffer("final3jig")).toBe(true);
    // The old last-chance code still works for anyone holding it
    expect(t.isRetentionOffer("save3inv")).toBe(true);
    expect(t.totePlanOfferPrice("save3inv")).toBe(1600);
  });
});

describe("racks under a sloped ceiling", () => {
  const walls: SlopedWall[] = [
    { shape: "one-side", widthIn: 192, leftIn: 96, rightIn: 40 },
    { shape: "one-side", widthIn: 500, leftIn: 20, rightIn: 180, flatIn: 60 },
    { shape: "peak", widthIn: 300, leftIn: 30, rightIn: 50, peakIn: 140 },
    { shape: "front-back", widthIn: 120, leftIn: 70 },
  ];
  const racks = [
    { toteType: "HDX", hasWheels: true, hasTop: true },
    { toteType: "GM", hasWheels: false, hasTop: false, sideways: true },
    { toteType: "MINI", hasWheels: false, hasTop: true },
  ] as const;

  it("keeps every rack under the ceiling, within the plan's rack limit", () => {
    for (const wall of walls) {
      const profile = ceilingProfile(wall);
      if ("error" in profile) throw new Error(profile.error);
      for (const options of racks) {
        for (const maxUnits of [1, 2, 8]) {
          const res = fitTotePlanToSlope(wall, options, maxUnits);
          if ("error" in res) throw new Error(res.error);
          expect(res.sections.length).toBeLessThanOrEqual(maxUnits);
          for (const s of res.sections) {
            const built = unitOuterSize({ ...options, cols: s.cols, rows: s.rows });
            const headroom = Math.min(ceilingAt(profile.points, s.x), ceilingAt(profile.points, s.x + built.widthIn));
            expect(s.x).toBeGreaterThanOrEqual(0);
            expect(s.x + built.widthIn).toBeLessThanOrEqual(wall.widthIn);
            expect(built.heightIn + (options.hasTop ? 0.75 : 0) + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(headroom + 1e-6);
          }
          // The design still encodes and opens as a plan
          const units = replacePlanUnits([{ ...options, cols: 1, rows: 1 }], 0, 1, res.sections);
          expect(decodeTotePlanDesign(encodeTotePlanDesign({ units }))).toEqual({ units });
        }
      }
    }
  });

  it("steps down before the slope reaches the tall rack's corner", () => {
    // 4 wide × 6 tall cleared this ceiling by 1/4" on paper: no good on a real one
    const res = fitTotePlanToSlope({ shape: "one-side", widthIn: 125, leftIn: 121, rightIn: 96 }, racks[0], 8);
    if ("error" in res) throw new Error(res.error);
    expect(res.sections.map((s) => [s.cols, s.rows])).toEqual([[3, 6], [2, 5]]);
  });

  it("swaps a row in place and leaves the other racks alone", () => {
    const other = { cols: 1, rows: 1, toteType: "HDX", hasWheels: false, hasTop: false } as const;
    const units = replacePlanUnits([other, unit, unit, other], 1, 2, [{ cols: 3, rows: 3 }]);
    expect(units).toEqual([other, { ...unit, cols: 3, rows: 3 }, other]);
  });

  it("counts the worktop when fitting a flat wall", () => {
    const options = { toteType: "HDX", hasWheels: true } as const;
    expect(fitTotePlanToWall(91.5, 69.25, options)?.rows).toBe(4);
    expect(fitTotePlanToWall(91.5, 69.25, { ...options, hasTop: true })?.rows).toBe(3);
  });
});
