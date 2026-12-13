import { describe, expect, it } from "vitest";
import { heelNails } from "@/lib/structures/rules/rafter-ties";
import { frameStructure } from "@/lib/structures/framing";
import { spliceRun } from "@/lib/structures/framing/walls";
import { overlappingMembers } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, type Opening, type StructureSpec } from "@/lib/structures/spec";

const shed = (patch: Partial<StructureSpec> & { roofPatch?: Partial<StructureSpec["roof"]>; floorPatch?: Partial<StructureSpec["floor"]> }): StructureSpec => {
  const { roofPatch, floorPatch, ...rest } = patch;
  const base = PRESETS["shed-12x16"];
  return { ...base, ...rest, roof: { ...base.roof, ...roofPatch }, floor: { ...base.floor, ...floorPatch } };
};
const codes = (spec: StructureSpec) => frameStructure(spec).issues.map((i) => i.code);
const window = (id: string, wall: Opening["wall"], offset: number, width = 24): Opening => ({ id, type: "window", wall, offset, width, height: 36, sill: 46, header: "2x6", swing: "out" });

describe("floor", () => {
  it("sizes joists and skids from the floor table when both are auto", () => {
    // 10×12: two 4×6 skids leave 120 − 11 = 109" > 2×6's 9'-0" (wet, No.2, 16")
    const f = frameStructure({ ...DEFAULT_SPEC, floor: { ...DEFAULT_SPEC.floor, joist: "auto" } }).floor;
    expect(f).toMatchObject({ joist: "2x6", skidCount: 3, maxSpan: 108 });
    expect(f.clearSpan).toBeCloseTo((120 - 5.5) / 2 - 5.5, 9);
  });

  it("errors when the chosen joist can't span between the skids", () => {
    const spec = shed({ foundation: { type: "skids", skid: "4x6", skidCount: 2 } });
    expect(codes(spec)).toContain("floor-span");
  });

  it("blocks long bays at mid-span", () => {
    // 2×10 on two skids: 133" clear (under 14'-0") but over 8 ft → one row,
    // one block between each pair of the 13 joist lines (2 bands + 11 joists)
    const f = frameStructure(shed({ foundation: { type: "skids", skid: "4x6", skidCount: 2 }, floorPatch: { joist: "2x10" } }));
    const blocks = f.members.filter((m) => m.role === "blocking");
    expect(blocks).toHaveLength(12);
    for (const b of blocks) expect(b.position[0]).toBeCloseTo(0, 9);
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("runs joists along the depth when the shed is wider than deep", () => {
    const f = frameStructure({ ...DEFAULT_SPEC, width: 144, depth: 120, openings: [] });
    expect(f.floor.joistsAlong).toBe("z");
    expect(f.floor.joistLength).toBe(114);
    expect(overlappingMembers(f.members)).toEqual([]);
  });
});

describe("walls", () => {
  it("splices a run over stud centers, keeping clear of other splices", () => {
    const joints = Array.from({ length: 18 }, (_, i) => (i + 1) * 16);
    expect(spliceRun(0, 288, 240, joints, [], 48)).toEqual([[0, 240], [240, 288]]);
    expect(spliceRun(3.5, 284.5, 240, joints, [240], 48)).toEqual([[3.5, 192], [192, 284.5]]);
    expect(spliceRun(0, 288, 240, [], [], 48)).toBeNull();
  });

  it("splices the plates of a 24 ft side wall, cap and top plate joints at least 24\" apart", () => {
    // Top plate 0–288 splits at the stud at 240. The cap (3.5–284.5) can
    // reach 243.5 on one board; 224 is within 24 of 240, so it splits at 208.
    const f = frameStructure(shed({ depth: 288 }));
    const left = f.members.filter((m) => m.assembly === "wall:left" && (m.role === "top-plate" || m.role === "cap-plate"));
    expect(left.map((m) => [m.role, m.length])).toEqual([
      ["top-plate", 240],
      ["top-plate", 48],
      ["cap-plate", 204.5],
      ["cap-plate", 76.5],
    ]);
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("refuses openings that leave the wall or overlap", () => {
    expect(codes(shed({ openings: [window("w", "left", 10)] }))).toContain("opening-outside");
    expect(codes(shed({ openings: [window("a", "left", 60), window("b", "left", 80)] }))).toContain("opening-overlap");
  });

  it("refuses a header that can't fit under the top plate", () => {
    // A tall window: RO top 10 + 80 + 1/4 = 90.25, + a 2×8 = 97.5 > 94.125
    const tall: Opening = { ...window("w", "left", 96), sill: 10, height: 80, header: "2x8" };
    expect(codes(shed({ openings: [tall] }))).toContain("header-fit");
  });

  it("puts a flat header in a gable wall away from the ridge post", () => {
    const f = frameStructure(shed({ openings: [window("w", "front", 30)] }));
    expect(f.walls.find((w) => w.id === "front")?.openings[0].header).toMatchObject({ kind: "flat", nominal: "2x4" });
  });

  // Headers: IRC Table R602.7(1), 30 psf column, building width 12 ft (the
  // 12×16 is 144" wide). Underside of the top plate: 1.5 + 92.625 = 94.125.
  // MIDCO sizes, 6/8 outswing: single 35.75 → RO 38.5; French 60 → 63, 72 → 75. RO top 81.75.
  const leftDoor = (width: number, header: Opening["header"] = "auto"): Opening => ({
    id: "door", type: width > 48 ? "door-double" : "door-prehung", wall: "left", offset: 96, width, height: 79.25, sill: 0, header, swing: "out",
  });
  // A wide window (RO = unit + 1/2) with its head at `top`
  const wideWindow = (unitWidth: number, top: number): Opening => ({ ...window("w", "left", 96, unitWidth), sill: 40.25, height: top - 0.25 - 40.25, header: "auto" });
  const leftOpening = (spec: StructureSpec) => frameStructure(spec).walls.find((w) => w.id === "left")!.openings[0];

  it("sizes an auto header from the table: the smallest 2-ply that spans", () => {
    // RO 38.5": 2-2×6 spans 6-0 (72") with NJ 1; 3.2 ft → 1 king (4 ft row)
    const o = leftOpening(shed({ openings: [leftDoor(35.75)] }));
    expect(o.header).toMatchObject({ kind: "bearing", nominal: "2x6" });
    expect([o.jacks, o.kings]).toEqual([1, 1]);
  });

  it("applies footnote f when cripples bear on the header", () => {
    // RO 98" (8.17 ft), a 97-1/2" window. With cripples above, 2×8/2×10/2×12
    // spans ×0.70: the 2×12 under an 82" RO top leaves 7/8" of cripples,
    // 127 × 0.7 = 88.9 < 98.
    expect(codes(shed({ openings: [wideWindow(97.5, 82)] }))).toContain("header-span");
    // An 82-7/8" head puts the 2×12 tight to the plate: braced, 10-7 = 127 ≥ 98.
    // NJ 2; 8.17 ft → the 10 ft row → 3 kings.
    const spec = shed({ openings: [wideWindow(97.5, 82.875)] });
    const o = leftOpening(spec);
    expect(o.header).toMatchObject({ kind: "bearing", nominal: "2x12", top: 94.125 });
    expect([o.jacks, o.kings]).toEqual([2, 3]);
    expect(frameStructure(spec).issues.map((i) => i.code)).not.toContain("header-span");
    expect(overlappingMembers(frameStructure(spec).members)).toEqual([]);
  });

  it("reads the 50 psf column for a heavier site", () => {
    // RO 63": at 30 psf a 2-2×6 spans 72; at 50 psf 61 < 63, 2×8 77×0.7 = 53.9,
    // 2×10 7-8 = 92 × 0.7 = 64.4 → 2×10, NJ 2
    const site = (g: number) => ({ ...PRESETS["shed-12x16"].site, groundSnowLoadPsf: g });
    expect(leftOpening(shed({ openings: [leftDoor(60)], site: site(30) })).header.nominal).toBe("2x6");
    const o = leftOpening(shed({ openings: [leftDoor(60)], site: site(50) }));
    expect([o.header.nominal, o.jacks]).toEqual(["2x10", 2]);
  });

  it("refuses a chosen header the table doesn't allow", () => {
    // RO 75": a 2-2×8 with cripples above spans 91 × 0.7 = 63.7; RO 63 fits it
    expect(codes(shed({ openings: [leftDoor(72, "2x8")] }))).toContain("header-span");
    expect(codes(shed({ openings: [leftDoor(60, "2x8")] }))).not.toContain("header-span");
  });

  it("needs the ground snow load, and stops at 70 psf", () => {
    const site = PRESETS["shed-12x16"].site;
    expect(codes(shed({ site: { ...site, groundSnowLoadPsf: undefined } }))).toContain("ground-snow");
    expect(codes(shed({ site: { ...site, groundSnowLoadPsf: 80 } }))).toContain("ground-snow");
    expect(codes(shed({ site: { ...site, groundSnowLoadPsf: 70 } }))).not.toContain("ground-snow");
    // With no openings, the roof's heel nailing still needs it
    expect(codes(shed({ site: { ...site, groundSnowLoadPsf: undefined }, openings: [] }))).toContain("ground-snow");
  });

  it("counts kings by wind (Table R602.7.5)", () => {
    const site = PRESETS["shed-12x16"].site;
    // RO 63" → the 6 ft row: 2 kings, or 1 at ≤ 115 mph Exposure B
    expect(leftOpening(shed({ openings: [leftDoor(60)] })).kings).toBe(2);
    expect(leftOpening(shed({ openings: [leftDoor(60)], site: { ...site, windMph: 110, exposure: "B" } })).kings).toBe(1);
    expect(codes(shed({ site: { ...site, windMph: 130, exposure: "C" } }))).toContain("wind");
  });

  it("gives a gable-wall opening a bearing header past R602.7.4's 24\" limit", () => {
    // Window head at 46-1/4: flat header top 47-3/4, 46.4" below the plate
    const low: Opening = { id: "w", type: "window", wall: "front", offset: 30, width: 24, height: 36, sill: 10, header: "2x6", swing: "out" };
    const f = frameStructure(shed({ openings: [low] }));
    expect(f.walls.find((w) => w.id === "front")?.openings[0].header).toMatchObject({ kind: "bearing", nominal: "2x6" });
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("frames a wall height that isn't a precut stud, cutting studs from stock", () => {
    const f = frameStructure(shed({ wallHeight: 110 }));
    const studs = f.members.filter((m) => m.role === "stud");
    expect(new Set(studs.map((m) => [m.stock, m.length].join()))).toEqual(new Set(["2x4,105.5"]));
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("doubles the sill from a 48\" rough opening (owner's call)", () => {
    const sills = (unit: number) => frameStructure(shed({ openings: [window("w", "left", 96, unit)] })).members.filter((m) => m.role === "sill").length;
    // RO = unit + 1/2
    expect([sills(47.5), sills(47.4375)]).toEqual([2, 1]);
  });

  it("doubles the sill under a wide window", () => {
    const f = frameStructure(shed({ openings: [window("w", "left", 96, 60)] }));
    expect(f.members.filter((m) => m.role === "sill")).toHaveLength(2);
    expect(overlappingMembers(f.members)).toEqual([]);
  });
});

describe("gable roof", () => {
  it("shortens the seat to keep the birdsmouth within D/4, and refuses under 1-1/2\" of bearing", () => {
    // 2×6 at 8/12: D/4 = 1.375 / sin(33.69°) = 2.479 → 2-7/16" seat, not 3-1/2"
    const f = frameStructure(shed({ roofPatch: { pitch: 8 } }));
    expect(f.roof?.commonRafter.seat).toBe(2.4375);
    expect(f.issues.map((i) => i.code)).not.toContain("rafter-heel");
    expect(overlappingMembers(f.members)).toEqual([]);
    // 2×4 at 12/12: 0.875 / sin(45°) = 1.237 → 1-3/16" < 1-1/2"
    expect(codes(shed({ roofPatch: { pitch: 12, rafter: "2x4" } }))).toContain("rafter-heel");
  });

  it("makes the ridge as deep as the rafter's plumb cut (2×6 at 12/12 needs a 2×10)", () => {
    // plumb cut = 5-1/2 × √2 = 7.78" > a 2×8's 7-1/4"
    const f = frameStructure(shed({ roofPatch: { pitch: 12 } }));
    expect(f.roof?.ridge).toBe("2x10");
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("needs a ridge beam below 3/12", () => {
    expect(codes(shed({ roofPatch: { pitch: 2 } }))).toContain("ridge-beam");
  });

  it("checks rafter span against the snow table and never extrapolates", () => {
    // 20 ft wide: 120 − 3.5 − 0.75 = 115.75" > 2×6 @ 24" for 50 psf (7'-5")
    const wide = shed({ width: 240, openings: [], roofPatch: { spacing: 24 }, site: { ...DEFAULT_SPEC.site, roofSnowLoadPsf: 50 } });
    expect(codes(wide)).toContain("rafter-span");
    expect(codes(shed({ roofPatch: { rafter: "2x12" } }))).toContain("rafter-span");
  });

  it("picks the smallest rafter that spans and keeps its heel when auto", () => {
    // 6/12: a 2×4 spans 67.75" (8'-7" at 16") on a 1-15/16" seat
    expect(frameStructure(shed({ roofPatch: { rafter: "auto" } })).roof?.rafter).toBe("2x4");
    // 12/12: the 2×4's seat would be 1-3/16"; 2×6 is next
    expect(frameStructure(shed({ roofPatch: { rafter: "auto", pitch: 12 } })).roof?.rafter).toBe("2x6");
  });

  it("uses ridge straps where a collar tie can't sit in the attic's upper third", () => {
    // 8×10 at 3/12, 2×6 rafters, 2×8 ridge: H_R = 47.25/4 + 5.669 − 7.25 = 10.232;
    // a 2×4 under the ridge has its bottom at 6.732 < 2/3 × 10.232 = 6.821
    const f = frameStructure({ ...PRESETS["shed-8x10"], roof: { ...PRESETS["shed-8x10"].roof, pitch: 3 } });
    expect(f.roof).toMatchObject({ ridge: "2x8", collarTies: 0, ridgeStraps: 2 });
    expect(f.members.filter((m) => m.role === "collar-tie")).toEqual([]);
    expect(f.issues.map((i) => i.code)).toContain("ridge-straps");
  });

  it("nails each rafter-tie heel joint per Table R802.5.2(1)", () => {
    // 12×16 at 6/12 → the 5:12 row; 16" spacing; 30 psf; 12 ft span → 3 (16d), 4 (10d at 1.2×)
    expect(heelNails(frameStructure(shed({})).roof!.heelJoint!)).toEqual({ common16d: 3, common10d: 4 });
    // 70 psf, 24" spacing, 4/12 → 4:12 row, 70 psf, 12 ft: 9
    const site = { ...PRESETS["shed-12x16"].site, groundSnowLoadPsf: 70 };
    expect(heelNails(frameStructure(shed({ site, roofPatch: { pitch: 4, spacing: 24 } })).roof!.heelJoint!)?.common16d).toBe(9);
  });

  it("frames no fly rafters or ladder without a rake overhang, and refuses one too small to frame", () => {
    const f = frameStructure(shed({ roofPatch: { rakeOverhang: 0 } }));
    expect(f.members.filter((m) => m.role === "fly-rafter" || m.role === "ladder-block")).toEqual([]);
    expect(f.members.find((m) => m.role === "ridge")?.length).toBe(192);
    expect(overlappingMembers(f.members)).toEqual([]);
    expect(codes(shed({ roofPatch: { rakeOverhang: 2 } }))).toContain("rake-small");
  });

  it("frames clean at 24\" spacing and with no eave overhang", () => {
    const f = frameStructure(shed({ roofPatch: { spacing: 24, eaveOverhang: 0 }, walls: { ...PRESETS["shed-12x16"].walls, spacing: 24 } }));
    expect(overlappingMembers(f.members)).toEqual([]);
    expect(f.members.filter((m) => m.role === "rafter").every((m) => m.profile?.length === 2)).toBe(true);
  });
});
