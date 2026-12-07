import { describe, expect, it } from "vitest";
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
const window = (id: string, wall: Opening["wall"], offset: number, width = 24): Opening => ({ id, type: "window", wall, offset, width, height: 36, sill: 46, header: "2x6" });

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

  it("splices the plates of a 24 ft side wall, cap and top plate joints 48\" apart", () => {
    const f = frameStructure(shed({ depth: 288 }));
    const left = f.members.filter((m) => m.assembly === "wall:left" && (m.role === "top-plate" || m.role === "cap-plate"));
    expect(left.map((m) => [m.role, m.length])).toEqual([
      ["top-plate", 240],
      ["top-plate", 48],
      ["cap-plate", 188.5],
      ["cap-plate", 92.5],
    ]);
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("refuses openings that leave the wall or overlap", () => {
    expect(codes(shed({ openings: [window("w", "left", 10)] }))).toContain("opening-outside");
    expect(codes(shed({ openings: [window("a", "left", 60), window("b", "left", 80)] }))).toContain("opening-overlap");
  });

  it("refuses a header that can't fit under the top plate", () => {
    const door: Opening = { id: "door", type: "door-prehung", wall: "left", offset: 96, width: 36, height: 90, sill: 0, header: "2x8" };
    expect(codes(shed({ openings: [door] }))).toContain("header-fit");
  });

  it("puts a flat header in a gable wall away from the ridge post", () => {
    const f = frameStructure(shed({ openings: [window("w", "front", 30)] }));
    expect(f.walls.find((w) => w.id === "front")?.openings[0].header).toMatchObject({ kind: "flat", nominal: "2x4" });
  });

  it("with no header table, frames the deepest header that fits and flags it", () => {
    const door: Opening = { id: "door", type: "door-prehung", wall: "left", offset: 96, width: 36, height: 80, sill: 0, header: "auto" };
    const f = frameStructure(shed({ openings: [door] }));
    // RO top 82 + 2×12 (11-1/4) = 93-1/4 ≤ 94-1/8
    expect(f.walls.find((w) => w.id === "left")?.openings[0].header.nominal).toBe("2x12");
    expect(f.issues.map((i) => i.code)).toContain("header-unsourced");
  });

  it("doubles the sill under a wide window", () => {
    const f = frameStructure(shed({ openings: [window("w", "left", 96, 60)] }));
    expect(f.members.filter((m) => m.role === "sill")).toHaveLength(2);
    expect(overlappingMembers(f.members)).toEqual([]);
  });
});

describe("gable roof", () => {
  it("refuses a birdsmouth that leaves too little rafter (2×6 at 8/12)", () => {
    // 5-1/2 − 3-1/2 × sin(33.69°) = 3.56" = 65% < 2/3
    expect(codes(shed({ roofPatch: { pitch: 8 } }))).toContain("rafter-heel");
    expect(codes(shed({ roofPatch: { pitch: 8, rafter: "2x8" } }))).not.toContain("rafter-heel");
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
    // 2×4 spans 67.75" easily but loses 45% to the seat; 2×6 is next
    expect(frameStructure(shed({ roofPatch: { rafter: "auto" } })).roof?.rafter).toBe("2x6");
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
