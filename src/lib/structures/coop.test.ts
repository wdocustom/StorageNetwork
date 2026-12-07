// ═══════════════════════════════════════════════════════════════════════════
// Golden coops: 4×8 raised, 8×8 walk-in, 10×12 walk-in (presets.ts)
//
// Expected numbers worked by hand from rules/coop.ts, not read off the
// engine. Shared facts:
//   2×4 walls, t = 3-1/2". Inside floor = (W − 7) × (D − 7).
//   Floor: 2×6 joists (5-1/2") under 23/32" subfloor, on 4×6 skids laid flat
//   (3-1/2") for a walk-in: top of subfloor 9.71875"; on 4×4 runners
//   (3-1/2") lifted 24" for the raised coop: 33.71875".
//   Nests 12 × 12 × 12, 15/32" dividers, floor 18" up, centered on the wall.
//   Roost bars 2×4 flat (3-1/2" wide), top 36" up, rows at 12" and 26" from
//   the wall (14" apart): the outer bar's edge 27.75" out. Droppings board
//   12" under the bars (36 − 1-1/2 − 12 = 22.5" up), 7" past the outer bar
//   (34.75" out). 10" of bar a bird.
//   Pop door 12 × 14 on the rough sill: its bottom 3" over the subfloor.
//   Ramp at 35°: plank length = (rise − 1.5 cos 35°) / sin 35°; cleats
//   2-1/2" wide with 3" gaps, the first 3" from the top, none in the last 3".
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { NEST_BANK_ID } from "@/lib/structures/framing/coop";
import { overlappingMembers, membersBounds } from "@/lib/structures/members";
import { COOP_PRESETS, PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { validateStructure } from "@/lib/structures/validate";
import { setCoop, setKind, sizeForFlock, openingTypesFor, addOpening } from "@/lib/structures/designer/edits";
import type { MemberRole } from "@/lib/structures/members";

const COS35 = Math.cos((35 * Math.PI) / 180);
const SIN35 = Math.sin((35 * Math.PI) / 180);
const plank = (rise: number) => (rise - 1.5 * COS35) / SIN35;
const WALKIN_FLOOR = 3.5 + 5.5 + 23 / 32;
const RAISED_FLOOR = 24 + WALKIN_FLOOR;

interface Golden {
  id: (typeof COOP_PRESETS)[number];
  floorTop: number;
  area: number;
  nests: { count: number; wall: string; s0: number; s1: number };
  roosts: { wall: string; rows: number; barLength: number };
  nestToRoost: number;
  ventArea: number;
  ramp: { length: number; cleats: number };
  counts: Partial<Record<MemberRole, number>>;
}

const GOLDEN: Golden[] = [
  {
    id: "coop-4x8",
    floorTop: RAISED_FLOOR,
    // 41 × 89 = 3649 sq in
    area: 3649 / 144,
    // 2 nests: 24 + 15/32 = 24.46875 wide on the 48" front, from 24 − 12.234375
    nests: { count: 2, wall: "front", s0: 11.765625, s1: 36.234375 },
    // On the back (opposite the nests): 41" bars, 6 × 10 = 60" → 2 rows
    roosts: { wall: "back", rows: 2, barLength: 41 },
    // Nests open at the front wall's inside face, 96 − 3.5 = 92.5 from the back; bars reach 3.5 + 27.75
    nestToRoost: 92.5 - 31.25,
    // Two 36 × 12 vents
    ventArea: 6,
    // Sill 33.71875 + 3 = 36.71875 over grade → 61.875"; cleats at 3, 8.5 … 52.5 (≤ 61.875 − 3 − 2.5)
    ramp: { length: plank(RAISED_FLOOR + 3), cleats: 10 },
    // Legs: 2 runners 96" long, (96 − 3.5) / 48 → 2 gaps → 3 legs each; a brace at each end leg.
    // Nest bank: bottom, back, 2 ends, 1 divider. Droppings board: 1 piece (41" < 96").
    // Doors: the pop door and the clean-out door.
    counts: {
      leg: 6, "leg-brace": 4, skid: 2,
      "nest-panel": 5, "nest-lip": 1, "nest-lid": 1,
      roost: 2, "roost-cleat": 2, "droppings-board": 1, "droppings-cleat": 4,
      "coop-door": 2, "pop-ramp": 1, "pop-ramp-cleat": 10,
    },
  },
  {
    id: "coop-8x8",
    floorTop: WALKIN_FLOOR,
    area: (89 * 89) / 144,
    // 3 nests: 36 + 2 × 15/32 = 36.9375 on the 96" left wall
    nests: { count: 3, wall: "left", s0: 48 - 36.9375 / 2, s1: 48 + 36.9375 / 2 },
    // 89" bars, 120" needed → 2 rows
    roosts: { wall: "right", rows: 2, barLength: 89 },
    nestToRoost: 92.5 - 31.25,
    // 2 × 32 × 24 + 14 × 24 = 1872 sq in
    ventArea: 1872 / 144,
    // Sill 12.71875 → 20.03"; cleats at 3, 8.5, 14
    ramp: { length: plank(WALKIN_FLOOR + 3), cleats: 3 },
    counts: { leg: 0, "nest-panel": 6, "nest-lip": 1, "nest-lid": 1, roost: 2, "roost-cleat": 2, "droppings-board": 1, "droppings-cleat": 4, "coop-door": 1, "pop-ramp": 1, "pop-ramp-cleat": 3 },
  },
  {
    id: "coop-10x12",
    floorTop: WALKIN_FLOOR,
    area: (113 * 137) / 144,
    // 5 nests: 60 + 4 × 15/32 = 61.875 on the 144" left wall
    nests: { count: 5, wall: "left", s0: 72 - 61.875 / 2, s1: 72 + 61.875 / 2 },
    // 137" bars, 200" needed → 2 rows
    roosts: { wall: "right", rows: 2, barLength: 137 },
    // 120 − 3.5 = 116.5 from the right wall's outside face
    nestToRoost: 116.5 - 31.25,
    // 2 × 24 × 24 + 2 × 40 × 24 = 3072 sq in
    ventArea: 3072 / 144,
    ramp: { length: plank(WALKIN_FLOOR + 3), cleats: 3 },
    // Droppings board 137" long: two pieces, a joint cleat between ledger and rail
    counts: { leg: 0, "nest-panel": 8, "nest-lip": 1, "nest-lid": 1, roost: 2, "roost-cleat": 2, "droppings-board": 2, "droppings-cleat": 5, "coop-door": 1, "pop-ramp": 1, "pop-ramp-cleat": 3 },
  },
];

describe.each(GOLDEN)("$id", (g) => {
  const spec = PRESETS[g.id];
  const framing = frameStructure(spec);
  const coop = framing.coop!;

  it("no two members share space", () => {
    expect(overlappingMembers(framing.members)).toEqual([]);
  });

  it("floor height, space and flock", () => {
    expect(framing.floor.floorTop).toBeCloseTo(g.floorTop, 9);
    expect(coop.area).toBeCloseTo(g.area, 9);
    // Sized at the recommended 4 sq ft a standard bird
    expect(coop.area).toBeGreaterThanOrEqual(spec.coop!.birds * 4);
    expect(coop.needArea).toEqual({ min: spec.coop!.birds * 3, design: spec.coop!.birds * 4 });
  });

  it("nest bank: one nest per 4 hens, 18\" up, framed into its wall", () => {
    expect(coop.nests).toMatchObject({ ...g.nests, needed: Math.ceil(spec.coop!.birds / 4), access: "exterior-lid" });
    expect(coop.nests!.s0).toBeCloseTo(g.nests.s0, 9);
    expect(coop.nests!.bottom).toBeCloseTo(g.floorTop + 18, 9);
    expect(coop.nests!.top).toBeCloseTo(g.floorTop + 30, 9);
    const wall = framing.walls.find((w) => w.id === g.nests.wall)!;
    const ro = wall.openings.find((o) => o.id === NEST_BANK_ID)!.ro;
    expect(ro.s0).toBeCloseTo(g.nests.s0, 9);
    expect(ro.s1).toBeCloseTo(g.nests.s1, 9);
    expect(ro.bottom).toBe(18);
    expect(ro.top).toBe(30);
  });

  it("roosts: opposite the nests, 10\" a bird, 36\" up, droppings board 12\" under", () => {
    expect(coop.roosts).toMatchObject({ ...g.roosts, needed: spec.coop!.birds * 10, reach: 27.75 });
    expect(coop.roosts.total).toBeGreaterThanOrEqual(coop.roosts.needed);
    expect(coop.roosts.top).toBeCloseTo(g.floorTop + 36, 9);
    expect(coop.droppingsBoard!.top).toBeCloseTo(g.floorTop + 22.5, 9);
    expect(coop.droppingsBoard!.reach).toBe(34.75);
    // The bars' tops sit at 36" over the subfloor
    const bars = framing.members.filter((m) => m.role === "roost");
    for (const b of bars) {
      expect(b.length).toBe(g.roosts.barLength);
      expect(membersBounds([b])!.max[1]).toBeCloseTo(g.floorTop + 36, 9);
    }
    // At least 4 ft from the nests (Penn State)
    expect(coop.nestToRoost).toBeCloseTo(g.nestToRoost, 9);
    expect(coop.nestToRoost).toBeGreaterThanOrEqual(48);
  });

  it("vents: 1 sq ft a bird, all at or above the roosts", () => {
    expect(coop.ventArea).toBeCloseTo(g.ventArea, 9);
    expect(coop.ventArea).toBeGreaterThanOrEqual(coop.ventNeeded);
    for (const v of spec.openings.filter((o) => o.type === "vent")) expect(v.sill).toBeGreaterThanOrEqual(36);
  });

  it("pop-door ramp from the sill to grade at 35°, cleated", () => {
    expect(coop.popRamp!.length).toBeCloseTo(g.ramp.length, 6);
    expect(coop.popRamp!.cleats).toBe(g.ramp.cleats);
    const ramp = framing.members.find((m) => m.role === "pop-ramp")!;
    expect(ramp.length).toBeCloseTo(g.ramp.length, 6);
    // Its lower edge rests on grade
    expect(membersBounds([ramp])!.min[1]).toBeCloseTo(0, 6);
  });

  it("member counts", () => {
    for (const [role, n] of Object.entries(g.counts)) expect(framing.stats.byRole[role as MemberRole] ?? 0, role).toBe(n);
  });

  it("only unsourced rules block it: no framing or flock errors, no coop warnings", () => {
    const v = validateStructure(spec, framing);
    expect(v.errors.map((e) => e.code).filter((c) => c !== "unsourced-rule" && c !== "design-basis")).toEqual([]);
    expect(v.warnings.map((w) => w.code).filter((c) => c !== "wind-assumed")).toEqual([]);
    const refs = v.errors.filter((e) => e.code === "unsourced-rule").map((e) => e.ref);
    expect(refs).toEqual(expect.arrayContaining(["roost-support", "nest-bank", "droppings-board", "pop-ramp"]));
    expect(refs.includes("coop-legs")).toBe(g.id === "coop-4x8");
  });

  it("materials list the fittings and the hardware cloth", () => {
    const t = takeoff(spec, framing, buildSurfaces(spec, framing));
    const coopLines = t.lines.filter((l) => l.group === "coop");
    expect(coopLines.find((l) => l.key === "hardware-cloth")!.priceable).toBe(false);
    // Every coop opening is built, never bought from MIDCO
    expect(t.lines.some((l) => l.key.startsWith("midco:") && !l.key.endsWith(":door"))).toBe(false);
    expect(coopLines.some((l) => l.key === "pt-2x10-8")).toBe(true);
    expect(t.tooLong).toEqual([]);
  });
});

describe("coop checks", () => {
  const base = PRESETS["coop-8x8"];
  const codes = (spec: typeof base) => {
    const v = validateStructure(spec);
    return { errors: v.errors.map((e) => e.code), warnings: v.warnings.map((w) => w.code) };
  };

  it("space: under 3 sq ft a bird is an error, under 4 a warning", () => {
    // 89 × 89 = 55.0 sq ft: 13 birds want 52 (fine), 14 want 56 (tight), 19 need 57 (too small)
    expect(codes({ ...base, coop: { ...base.coop!, birds: 13 } }).warnings).not.toContain("coop-space");
    expect(codes({ ...base, coop: { ...base.coop!, birds: 14 } }).warnings).toContain("coop-space");
    expect(codes({ ...base, coop: { ...base.coop!, birds: 18 } }).errors).not.toContain("coop-space");
    expect(codes({ ...base, coop: { ...base.coop!, birds: 19 } }).errors).toContain("coop-space");
  });

  it("nests, roost bar, vents and the pop door are checked against the flock", () => {
    expect(codes({ ...base, coop: { ...base.coop!, nests: { ...base.coop!.nests, count: 2 } } }).warnings).toContain("coop-nests");
    expect(codes({ ...base, coop: { ...base.coop!, roosts: { rows: 1 } } }).warnings).toContain("roost-length");
    expect(codes({ ...base, openings: base.openings.filter((o) => o.type !== "vent") }).warnings).toContain("coop-vents");
    expect(codes({ ...base, openings: base.openings.filter((o) => o.type !== "pop-door") }).warnings).toContain("pop-door");
    expect(codes({ ...base, openings: base.openings.map((o) => (o.id === "vent-left" ? { ...o, sill: 24 } : o)) }).warnings).toContain("vent-low");
    // Six rows reach 3.5 + 12 + 5 × 14 + 1.75 = 87.25": inside 8 ft (92.5), not 6 ft (68.5)
    expect(codes({ ...base, coop: { ...base.coop!, roosts: { rows: 6 } } }).errors).not.toContain("roost-fit");
    expect(codes({ ...base, width: 72, coop: { ...base.coop!, roosts: { rows: 6 } } }).errors).toContain("roost-fit");
  });

  it("interior nests: a box on the wall with a lip, no opening in the wall", () => {
    const spec = { ...base, coop: { ...base.coop!, nests: { ...base.coop!.nests, access: "interior" as const } } };
    const f = frameStructure(spec);
    expect(overlappingMembers(f.members)).toEqual([]);
    expect(f.walls.flatMap((w) => w.openings).some((o) => o.id === NEST_BANK_ID)).toBe(false);
    expect(f.stats.byRole["nest-support"]).toBe(3);
    // Nests 12" deep from the wall: the entrance is 12 + 15/32 further from the far wall
    expect(f.coop!.nestToRoost).toBeCloseTo(92.5 - 12 - 15 / 32 - 31.25, 9);
  });

  it("legs over the leg detail's tallest are an error", () => {
    const raised = PRESETS["coop-4x8"];
    expect(codes({ ...raised, coop: { ...raised.coop!, legHeight: 36 } }).errors).not.toContain("leg-height");
    expect(codes({ ...raised, coop: { ...raised.coop!, legHeight: 37 } }).errors).toContain("leg-height");
  });
});

describe("coop designer edits", () => {
  it("switches between a shed and a coop", () => {
    const coop = setKind(PRESETS["shed-10x12"], "coop");
    expect(coop.kind).toBe("coop");
    expect(coop.width).toBe(96);
    expect(setKind(coop, "shed").kind).toBe("shed");
    expect(openingTypesFor(coop)).toContain("pop-door");
    expect(openingTypesFor(PRESETS["shed-10x12"])).not.toContain("vent");
  });

  it("a raised coop goes on legs, a walk-in back on skids", () => {
    const raised = setCoop(PRESETS["coop-8x8"], { style: "raised" });
    expect(raised.foundation.type).toBe("legs");
    expect(raised.coop!.legHeight).toBe(24);
    const walkIn = setCoop(raised, { style: "walk-in" });
    expect(walkIn.foundation).toMatchObject({ type: "gravel-skids", skid: "4x6" });
    expect(walkIn.coop!.legHeight).toBe(0);
  });

  it("sizes for the flock: the smallest footprint with 4 sq ft a bird inside", () => {
    // 6 raised: 24 sq ft = 3456 sq in; 4×6 gives 41 × 65 = 2665, 4×8 gives 41 × 89 = 3649
    const six = sizeForFlock(setCoop(PRESETS["coop-4x8"], { birds: 6 }));
    expect([six.width, six.depth]).toEqual([48, 96]);
    // 20 walk-in: 11,520 sq in; 8×10 gives 89 × 113 = 10,057, 8×12 gives 89 × 137 = 12,193
    const twenty = sizeForFlock(setCoop(PRESETS["coop-8x8"], { birds: 20 }));
    expect([twenty.width, twenty.depth]).toEqual([96, 144]);
    expect(twenty.coop!.nests.count).toBe(5);
  });

  it("adds a vent at roost height", () => {
    const { spec, id } = addOpening(PRESETS["coop-10x12"], "vent", "right");
    expect(id).toBe("vent");
    expect(spec.openings.find((o) => o.id === "vent")).toMatchObject({ type: "vent", width: 24, height: 12, sill: 36 });
  });
});
