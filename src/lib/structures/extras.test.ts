// ═══════════════════════════════════════════════════════════════════════════
// Golden extras: the 10×12 gable preset (120 × 144, 6/12, 2×6 rafters) with
// a loft over both ends 48" deep, a 48"-wide ramp at the front door (the
// owner's wedge ramp at 1" a foot), and
// that door made a 60 × 78 opening for site-built barn doors. Every
// expected number is worked by hand.
//
// Rafter marks: ±71.25 at the gable ends, and −56, −40, −24, −8, 8, 24, 40,
// 56. Floor top 9.71875"; plate top 106.84375".
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from "vitest";
import { getStructureStock, longestLength } from "@/lib/structures/catalog";
import { frameStructure } from "@/lib/structures/framing";
import { doorLeaves } from "@/lib/structures/framing/doors";
import { overlappingMembers } from "@/lib/structures/members";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const base = PRESETS["shed-10x12"];
const FLOOR_TOP = 3.5 + 5.5 + 23 / 32;
const PLATE_TOP = FLOOR_TOP + 97.125;
const spec: StructureSpec = {
  ...base,
  loft: { side: "both", depth: 48 },
  ramp: { wall: "front", width: 48 },
  openings: base.openings.map((o) => (o.id === "door" ? { ...o, type: "door-barn-sitebuilt" as const, width: 60, height: 78 } : o)),
};
const f = frameStructure(spec);
const slabs = buildSurfaces(spec, f);

describe("10×12 with a loft, a ramp and site-built doors", () => {
  it("has no two members in the same space, unique ids, and stock that's sold", () => {
    expect(overlappingMembers(f.members)).toEqual([]);
    expect(new Set(f.members.map((m) => m.id)).size).toBe(f.members.length);
    for (const m of f.members) {
      const stock = getStructureStock(m.stock)!;
      expect(stock, m.id).toBeDefined();
      expect(m.length, m.id).toBeLessThanOrEqual(longestLength(stock) + 1e-6);
    }
  });

  describe("loft", () => {
    it("turns the ties within 48 inches of each end into joists sized from the dry floor table", () => {
      // Front: marks at or past 72 − 48 = 24; back: at or before −24
      expect(f.loft!.joistZ).toEqual([-56, -40, -24, 24, 40, 56]);
      // Clear span 120 − 2 × 3.5 = 113": 2×6 No.2 at 16" goes 112" (9-4), 2×8 142" (11-10)
      expect(f.loft!.span).toBe(113);
      expect(f.loft!.joist).toBe("2x8");
      expect(f.loft!.limit).toBe(142);
      expect(f.stats.byRole["loft-joist"]).toBe(6);
      // The other two interior pairs keep their 2×4 ties
      expect(f.stats.byRole["rafter-tie"]).toBe(2);
    });

    it("cuts the joist ends down to the rafters' top line", () => {
      // 2×8 (7.25") is deeper than the 2×6 rafter's plumb cut (5.5 √5 / 2 = 6.149"): the
      // ends drop from 7.25 to 6.149 over (7.25 − 6.149) / (1/2) = 2.202" at each wall
      const joist = f.members.find((m) => m.id === "loft/joist/01")!;
      expect(joist.profile).toBeDefined();
      expect(joist.length).toBe(120);
    });

    it("decks from the innermost joist's far face to the gable wall, where the rafters clear it", () => {
      const front = f.loft!.decks.find((d) => d.end === "front")!;
      // Joist at mark 24 sits on its center side: 24 − 3/4 − 1-1/2 = 21.75; gable wall inside face 72 − 3.5
      expect(front.z0).toBe(21.75);
      expect(front.z1).toBe(68.5);
      // Rafter underside rises 1/2" a inch from the wall's outside corner; it must clear 7.25 + 23/32 = 7.96875
      expect(front.x0).toBeCloseTo(-60 + 7.96875 / 0.5, 9);
      expect(front.y).toBe(PLATE_TOP + 7.25);
      expect(slabs.filter((s) => s.id.startsWith("loft:"))).toHaveLength(2);
    });

    it("hangs each deck's gable-end edge on a ledger", () => {
      expect(f.stats.byRole["loft-ledger"]).toBe(2);
      const ledger = f.members.find((m) => m.id === "loft/ledger/front")!;
      // From x = −44.0625 to 44.0625
      expect(ledger.length).toBeCloseTo(88.125, 9);
    });
  });

  describe("ramp", () => {
    it("falls 1 inch a foot on wedges from a ledger, its top flush with the floor", () => {
      const r = f.ramp!;
      expect(r.rise).toBeCloseTo(FLOOR_TOP, 9);
      // tan θ = 1/12, cos θ = 12/√145. The top's underside at the wall: 9.71875 − 0.71875 √145 / 12 = 8.99751;
      // the wedges start 1-1/2" out (past the ledger), so they stand 1.5/12 lower: 8.87251, and run 12× that
      const yWall = FLOOR_TOP - (0.71875 * Math.sqrt(145)) / 12;
      const h = yWall - 1.5 / 12;
      expect(r.wedgeHeight).toBeCloseTo(h, 9);
      expect(r.wedgeLength).toBeCloseTo(12 * h, 9);
      // 3/4" standoff + 1-1/2" ledger + 106.47"
      expect(r.run).toBeCloseTo(2.25 + 12 * h, 9);
      // 8.87" fits a 2×10 (9-1/4") and not a 2×8 (7-1/4")
      expect(r.wedgeStock).toBe("pt-2x10");
      // Centered on the door at 60: 36 to 84; (48 − 1.5) / 6 → 8 gaps, 9 wedges 5.8125" apart
      expect([r.s0, r.s1]).toEqual([36, 84]);
      expect(r.wedges).toEqual(Array.from({ length: 9 }, (_, k) => 36.75 + 5.8125 * k));
      expect(f.stats.byRole["ramp-ledger"]).toBe(1);
      // Top down the slope (108.72 − 0.75) √145 / 12 = 108.35": a 48 × 96 piece and a 48 × 12.35 piece
      expect(f.stats.byRole["ramp-top"]).toBe(2);
    });

    it("rips two wedges from each 10-foot 2×10", () => {
      const t = takeoff(spec, f, slabs);
      const ramp = t.lines.filter((l) => l.group === "ramp");
      expect(ramp.find((l) => l.key === "pt-2x10-10")!.qty).toBe(5);
      expect(ramp.find((l) => l.key === "ply-23/32-tg")!.qty).toBe(2);
    });

    it("needs a door on its wall", () => {
      const v = validateStructure({ ...spec, ramp: { wall: "back", width: 48 } });
      expect(v.errors.map((e) => e.code)).toContain("ramp-door");
    });
  });

  describe("site-built doors", () => {
    it("splits a 60-inch opening into two leaves, 1/4 inch gaps all round", () => {
      const [l, r] = f.doors[0].leaves;
      // (60 − 2 × 0.25 − 0.25) / 2 = 29.625; the opening runs 30 to 90 on the front wall
      expect(l).toEqual({ s0: 30.25, s1: 59.875, y0: 0.25, y1: 77.75, hinge: "left" });
      expect(r).toEqual({ s0: 60.125, s1: 89.75, y0: 0.25, y1: 77.75, hinge: "right" });
      expect(doorLeaves({ s0: 0, s1: 36, bottom: 0, top: 78 })).toHaveLength(1);
    });

    it("frames each leaf with two rails, two stiles and a brace, inside the wall", () => {
      const leaf = f.members.filter((m) => m.id.startsWith("door:door/leaf-1/"));
      expect(leaf.map((m) => m.id.split("/").pop()).sort()).toEqual(["brace", "rail-bottom", "rail-top", "stile-hinge", "stile-latch"]);
      // Rails the leaf's width; stiles between them: 77.5 − 2 × 3.5
      expect(leaf.find((m) => m.id.endsWith("rail-top"))!.length).toBeCloseTo(29.625, 9);
      expect(leaf.find((m) => m.id.endsWith("stile-hinge"))!.length).toBeCloseTo(70.5, 9);
    });

    it("lists door skins, hinges and a latch, and no MIDCO unit for the door", () => {
      const t = takeoff(spec, f, slabs);
      const doors = t.lines.filter((l) => l.group === "doors");
      // Two 29.625 × 77.5 skins from one 4×8 sheet each
      expect(doors.find((l) => l.key === "siding-t1-11")!.qty).toBe(2);
      expect(doors.find((l) => l.key === "door-hinge")!.qty).toBe(6);
      expect(doors.find((l) => l.key === "door-latch")!.qty).toBe(1);
      expect(doors.some((l) => l.key === "midco:door")).toBe(false);
      // Two loft decks, 88.125 × 46.75: a sheet each
      expect(t.lines.find((l) => l.key === "ply-23/32-tg" && l.group === "loft")!.qty).toBe(2);
    });
  });

  it("reports the three unsourced rules it leans on, and nothing else", () => {
    const v = validateStructure(spec, f);
    expect(v.errors.map((e) => e.ref).sort()).toEqual(["loft-ledger", "ramp-fastening", "site-door"]);
  });
});
