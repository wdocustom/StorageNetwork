// ═══════════════════════════════════════════════════════════════════════════
// Golden sheds: 8×10, 10×12, 12×16 gable (presets.ts)
//
// Every expected number here is worked out by hand from the layout rules,
// not copied from the engine. Shared facts:
//   2×4 wall t = 3-1/2", studs 16" o.c., precut 92-5/8" studs, so the
//   underside of the top plate is 1-1/2 + 92-5/8 = 94-1/8" above the floor.
//   Floor: 4×6 skids laid flat (3-1/2" tall), 2×6 joists (5-1/2"), 23/32"
//   subfloor → top of subfloor 9-23/32" = 9.71875". Wall height 97-1/8" →
//   plate top 106.84375".
//   Roof 6/12: cos θ = 0.894427, sin θ = 0.447214; 2×6 rafters (5-1/2"),
//   ridge face at x = ±3/4", 12" eave overhang, 6" rake.
//   Openings: prehung/double door RO = unit + 2" wide, + 2" tall from the
//   floor; window RO = unit + 1/2" each way (1/4" top and bottom).
//   Wall s is measured from the wall's left end seen from outside. Side
//   walls run through (0 to depth); gable walls sit between them
//   (3-1/2" to width − 3-1/2"). Layout marks come from the back (side
//   walls) or the left (gable walls), so on the back and right walls
//   s = length − mark. Positions listed are left edges (mark − 3/4").
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from "vitest";
import { getStructureStock, longestLength } from "@/lib/structures/catalog";
import { frameStructure, type FramingResult, type WallFrame } from "@/lib/structures/framing";
import { overlappingMembers, memberVertices } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import { validateStructure } from "@/lib/structures/validate";
import type { MemberRole } from "@/lib/structures/members";
import type { WallId } from "@/lib/structures/spec";

const COS = Math.cos(Math.atan(0.5));
const SIN = Math.sin(Math.atan(0.5));
const PLUMB = 5.5 / COS; // 6.14919
const FLOOR_TOP = 3.5 + 5.5 + 23 / 32;
const PLATE_TOP = FLOOR_TOP + 97.125;

const wall = (f: FramingResult, id: WallId) => f.walls.find((w) => w.id === id) as WallFrame;
const at = (w: WallFrame, role: MemberRole) => w.verticals.filter((v) => v.role === role).map((v) => v.s0);
/** 16" marks from 16 up to `last`, as left edges on a wall measured from the mark origin */
const marks = (from: number, to: number) => Array.from({ length: (to - from) / 16 + 1 }, (_, i) => from + i * 16 - 0.75);
/** The same marks on a wall measured from the other end */
const mirrored = (length: number, from: number, to: number) => marks(from, to).map((s) => length - s - 1.5).sort((a, b) => a - b);

interface Golden {
  id: keyof typeof PRESETS;
  counts: Partial<Record<MemberRole, number>>;
  total: number;
  walls: Record<WallId, Partial<Record<MemberRole, number[]>>>;
  ro: Record<string, { s0: number; s1: number; bottom: number; top: number }>;
  rafterZ: number[];
  run: number; // W/2 − 3/4
  width: number;
}

const GOLDEN: Golden[] = [
  {
    id: "shed-8x10",
    // 96 × 120. Joists across 96 at marks 16…112 (7). 2 skids.
    // Door: MIDCO 3/0 × 6/8 outswing, frame 37-1/2 × 81-1/4, RO 38-1/2 ×
    // 81-3/4 at 28.75–67.25; jacks 27.25/67.25, kings 25.75/68.75.
    // Studs: front 16, 80 (32/48/64 fall in the door RO → top
    // cripples); back 16…80 (5); left 16…112 (7); right 7.
    // Rafters: ends ±59.25 + marks −44…52 (7) = 9 pairs. Collar ties
    // (≤ 48" gaps from the gable ends): −12, 36. Gable studs at x = ±16,
    // ±32 each end (0 is the ridge post). Ladder: 51.33" of slope / 24
    // → 3 gaps → 4 blocks per fly rafter.
    counts: {
      skid: 2, rim: 4, band: 2, "floor-joist": 7, "bottom-plate": 5, "top-plate": 4, "cap-plate": 4,
      "corner-stud": 12, stud: 21, "king-stud": 2, "jack-stud": 2, header: 2, "header-spacer": 1, "top-cripple": 3,
      ridge: 1, rafter: 18, "rafter-tie": 7, "collar-tie": 2, "ridge-post": 2, "gable-stud": 8, "fly-rafter": 4, "ladder-block": 16,
    },
    total: 129,
    walls: {
      front: { stud: [15.25, 79.25], "corner-stud": [3.5, 91], "king-stud": [25.75, 68.75], "jack-stud": [27.25, 67.25], "top-cripple": [31.25, 47.25, 63.25] },
      back: { stud: marks(16, 80), "corner-stud": [3.5, 91] },
      left: { stud: marks(16, 112), "corner-stud": [0, 3.5, 115, 118.5] },
      right: { stud: mirrored(120, 16, 112), "corner-stud": [0, 3.5, 115, 118.5] },
    },
    ro: { door: { s0: 28.75, s1: 67.25, bottom: 0, top: 81.75 } },
    rafterZ: [-59.25, -44, -28, -12, 4, 20, 36, 52, 59.25],
    run: 47.25,
    width: 96,
  },
  {
    id: "shed-10x12",
    // 120 × 144. 3 skids (2 would leave 109" > 2×6's 9'-0" wet span).
    // Front: MIDCO 5/0 French outswing, frame 62 × 81-1/4, RO 63 × 81-3/4
    // at 28.5–91.5 (5.25 ft): 2-2×8 header (91 × 0.7 = 63.7 ≥ 63), NJ 1, 2
    // kings each side (6 ft row) at 24/25.5 and 93/94.5, so mark 96
    // (95.25–96.75) lands on a king and is dropped; 16 and 112 are studs,
    // 32…80 top cripples. Back: marks 16…112 from the right. Right wall: window RO
    // 59.75–84.25 (kings 56.75 and 85.75); marks 80 and 64 (s = 64, 80)
    // fall in it → top and bottom cripples, plus end cripples at 59.75 and
    // 82.75.
    counts: {
      skid: 3, rim: 4, band: 2, "floor-joist": 8, "bottom-plate": 5, "top-plate": 4, "cap-plate": 4,
      "corner-stud": 12, stud: 23, "king-stud": 6, "jack-stud": 4, header: 4, "header-spacer": 2, "top-cripple": 6,
      sill: 1, "bottom-cripple": 4,
      ridge: 1, rafter: 20, "rafter-tie": 8, "collar-tie": 2, "ridge-post": 2, "gable-stud": 14, "fly-rafter": 4, "ladder-block": 16,
    },
    total: 159,
    walls: {
      front: { stud: [15.25, 111.25], "corner-stud": [3.5, 115], "king-stud": [24, 25.5, 93, 94.5], "jack-stud": [27, 91.5], "top-cripple": [31.25, 47.25, 63.25, 79.25] },
      back: { stud: mirrored(120, 16, 112), "corner-stud": [3.5, 115] },
      left: { stud: marks(16, 128), "corner-stud": [0, 3.5, 139, 142.5] },
      right: {
        stud: [15.25, 31.25, 47.25, 95.25, 111.25, 127.25],
        "king-stud": [56.75, 85.75],
        "jack-stud": [58.25, 84.25],
        "top-cripple": [63.25, 79.25],
        "bottom-cripple": [59.75, 63.25, 79.25, 82.75],
        "corner-stud": [0, 3.5, 139, 142.5],
      },
    },
    ro: { door: { s0: 28.5, s1: 91.5, bottom: 0, top: 81.75 }, "window-right": { s0: 59.75, s1: 84.25, bottom: 45.75, top: 82.25 } },
    rafterZ: [-71.25, -56, -40, -24, -8, 8, 24, 40, 56, 71.25],
    run: 59.25,
    width: 120,
  },
  {
    id: "shed-12x16",
    // 144 × 192. Front: MIDCO 6/0 French outswing, frame 74 × 81-1/4, RO
    // 75 × 81-3/4 at 34.5–109.5 (6.25 ft): 2-2×10 header (108 × 0.7 = 75.6
    // ≥ 75; a 2×8 fails footnote f), NJ 1, 2 kings each side (8 ft row) at
    // 30/31.5 and 111/112.5, so marks 32 and 112 land on the kings
    // (dropped); 48…96 top cripples. Side walls:
    // window RO 83.75–108.25 centered at 96; marks 80 and 112 just touch
    // the kings (80.75, 109.75) and stay studs; 96 becomes cripples. The
    // right wall mirrors the left exactly (192 is a multiple of 16).
    counts: {
      skid: 3, rim: 4, band: 2, "floor-joist": 11, "bottom-plate": 5, "top-plate": 4, "cap-plate": 4,
      "corner-stud": 12, stud: 30, "king-stud": 8, "jack-stud": 6, header: 6, "header-spacer": 3, "top-cripple": 6,
      sill: 2, "bottom-cripple": 6,
      ridge: 1, rafter: 26, "rafter-tie": 11, "collar-tie": 3, "ridge-post": 2, "gable-stud": 16, "fly-rafter": 4, "ladder-block": 20,
    },
    total: 195,
    walls: {
      front: { stud: [15.25, 127.25], "corner-stud": [3.5, 139], "king-stud": [30, 31.5, 111, 112.5], "jack-stud": [33, 109.5], "top-cripple": [47.25, 63.25, 79.25, 95.25] },
      back: { stud: mirrored(144, 16, 128), "corner-stud": [3.5, 139] },
      left: {
        stud: [15.25, 31.25, 47.25, 63.25, 79.25, 111.25, 127.25, 143.25, 159.25, 175.25],
        "king-stud": [80.75, 109.75],
        "jack-stud": [82.25, 108.25],
        "top-cripple": [95.25],
        "bottom-cripple": [83.75, 95.25, 106.75],
        "corner-stud": [0, 3.5, 187, 190.5],
      },
      right: {
        stud: [15.25, 31.25, 47.25, 63.25, 79.25, 111.25, 127.25, 143.25, 159.25, 175.25],
        "top-cripple": [95.25],
        "bottom-cripple": [83.75, 95.25, 106.75],
        "corner-stud": [0, 3.5, 187, 190.5],
      },
    },
    ro: { door: { s0: 34.5, s1: 109.5, bottom: 0, top: 81.75 }, "window-left": { s0: 83.75, s1: 108.25, bottom: 45.75, top: 82.25 }, "window-right": { s0: 83.75, s1: 108.25, bottom: 45.75, top: 82.25 } },
    rafterZ: [-95.25, -80, -64, -48, -32, -16, 0, 16, 32, 48, 64, 80, 95.25],
    run: 71.25,
    width: 144,
  },
];

describe.each(GOLDEN)("$id", (g) => {
  const spec = PRESETS[g.id];
  const f = frameStructure(spec);

  it("has the hand-counted members", () => {
    expect(f.stats.byRole).toEqual(g.counts);
    expect(f.stats.memberCount).toBe(g.total);
  });

  it("puts every stud, king, jack and cripple where the layout says", () => {
    for (const [id, expected] of Object.entries(g.walls) as [WallId, Partial<Record<MemberRole, number[]>>][]) {
      for (const [role, positions] of Object.entries(expected) as [MemberRole, number[]][]) {
        expect(at(wall(f, id), role), `${id} ${role}`).toEqual(positions);
      }
    }
  });

  it("frames each opening's rough opening", () => {
    const ros = Object.fromEntries(f.walls.flatMap((w) => w.openings.map((o) => [o.id, o.ro])));
    expect(ros).toEqual(g.ro);
  });

  it("buys precut studs for full-height studs", () => {
    for (const m of f.members.filter((x) => x.role === "stud" || x.role === "king-stud" || x.role === "corner-stud")) {
      expect(m.stock).toBe("stud-92-5/8");
      expect(m.length).toBeCloseTo(92.625, 9);
    }
  });

  it("sits the floor on the skids and the walls on the subfloor", () => {
    expect(f.floor.floorTop).toBeCloseTo(FLOOR_TOP, 9);
    expect(f.roof?.plateTop).toBeCloseTo(PLATE_TOP, 9);
  });

  it("spaces rafter pairs on the stud layout", () => {
    expect(f.roof?.rafterZ).toEqual(g.rafterZ);
  });

  it("cuts the common rafter to the hand-worked geometry", () => {
    const r = f.roof!.commonRafter;
    expect(r.angleDeg).toBeCloseTo(26.5651, 4);
    expect(r.lineLength).toBeCloseTo(g.run / COS, 9);
    // Seat cut back from 3-1/2 so the notch stays within D/4: 1.375 / sin = 3.0745 → 3-1/16
    expect(r.seat).toBe(3.0625);
    expect(r.heelCut).toBeCloseTo(3.0625 / 2, 9);
    expect(r.remainingDepth).toBeCloseTo(5.5 - 3.0625 * SIN, 9);
    expect(5.5 - r.remainingDepth).toBeLessThanOrEqual(5.5 / 4);
    expect(r.plumbDepth).toBeCloseTo(PLUMB, 9);
    expect(r.tailLength).toBeCloseTo(12 / COS, 9);
    // Overall board: ridge long point to tail short point along the edge
    expect(r.boardLength).toBeCloseTo((g.run + 12) / COS + PLUMB * SIN, 6);
    expect(f.roof!.ridge).toBe("2x8");
    expect(f.roof!.ridgeTop).toBeCloseTo(PLATE_TOP + g.run * 0.5 + PLUMB, 9);
  });

  it("seats every common rafter on the plate for its seat length, in from the wall's outside face", () => {
    for (const m of f.members.filter((x) => x.role === "rafter")) {
      // (vertices go through the Euler angles, rounded to 1e-4°: ~1e-5" of drift)
      const onPlate = memberVertices(m).filter((p) => Math.abs(p[1] - PLATE_TOP) < 1e-3).map((p) => Math.abs(p[0]));
      expect(Math.min(...onPlate)).toBeCloseTo(g.width / 2 - 3.0625, 3);
      expect(Math.max(...onPlate)).toBeCloseTo(g.width / 2, 3);
    }
  });

  it("has no two members in the same space", () => {
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("cuts every member from a board or sheet that's sold", () => {
    for (const m of f.members) {
      const stock = getStructureStock(m.stock);
      expect(stock, m.id).toBeDefined();
      expect(m.length, m.id).toBeLessThanOrEqual(longestLength(stock!) + 1e-6);
      expect(m.thickness, m.id).toBeCloseTo(stock!.thickness, 9);
    }
  });

  it("has unique member ids", () => {
    expect(new Set(f.members.map((m) => m.id)).size).toBe(f.members.length);
  });

  it("passes validation: every rule it uses is sourced or the owner's", () => {
    const v = validateStructure(spec, f);
    expect(v.errors).toEqual([]);
    expect(v.ok).toBe(true);
  });

  it("frames in well under the 50 ms budget", () => {
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) frameStructure(spec);
    expect((performance.now() - t0) / 5).toBeLessThan(50);
  });
});

describe("8×10 gable details", () => {
  const f = frameStructure(PRESETS["shed-8x10"]);

  it("cuts gable studs to the rafter line with both lengths", () => {
    // Front gable stud at mark 16 (x = −32): edges at |x| 32.75 and 31.25;
    // underside of the rafter = plate top + (48 − |x|) × 1/2
    const stud = f.members.find((m) => m.id === "wall:front/gable-stud/01")!;
    expect(stud.cut).toMatchObject({ kind: "angle", ends: 1 });
    if (stud.cut.kind !== "angle") throw new Error("cut");
    expect(stud.cut.longPoint).toBeCloseTo((48 - 31.25) / 2, 9);
    expect(stud.cut.shortPoint).toBeCloseTo((48 - 32.75) / 2, 9);
    expect(stud.cut.degrees).toBeCloseTo(26.5651, 4);
  });

  it("makes the door header in the gable wall bearing, since the ridge post sits over it", () => {
    expect(wall(f, "front").openings[0].header).toMatchObject({ kind: "bearing", nominal: "2x8", length: 41.5, top: 81.75 + 7.25 });
  });

  it("keeps the collar ties in the upper third of the attic (R802.4.6)", () => {
    // Ridge top 47.25/2 + 6.149 = 29.774 above the plate; H_R to the ridge's
    // bottom = 29.774 − 7.25 = 22.524; upper third from 15.016. Collar bottom
    // 22.524 − 3.5 = 19.024.
    expect(f.roof).toMatchObject({ collarTies: 2, ridgeStraps: 0 });
    expect(f.issues.map((i) => i.code)).not.toContain("ridge-straps");
  });
});
