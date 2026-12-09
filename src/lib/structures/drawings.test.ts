import { describe, expect, it } from "vitest";
import { convexHull, cutList, cutText, floorFramingPlan, markFor, roofSection, wallElevation } from "@/lib/structures/drawings";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { WALL_IDS } from "@/lib/structures/spec";

const shed = PRESETS["shed-10x12"];
const f = frameStructure(shed);

describe("construction drawings", () => {
  it("outlines a point set by its hull", () => {
    expect(convexHull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]]).length).toBe(4);
  });

  it("draws each wall from outside, end to end, studs at full height", () => {
    for (const w of WALL_IDS) {
      const e = wallElevation(shed, f, w)!;
      const own = new Set(f.members.filter((m) => m.assembly === `wall:${w}`).map((m) => m.id));
      const mine = e.members.filter((m) => own.has(m.id));
      expect(mine.length).toBe(own.size);
      // Anything else is an end rafter sitting on the wall, never a fly rafter
      for (const m of e.members.filter((x) => !own.has(x.id))) expect(m.role).not.toBe("fly-rafter");
      const xs = mine.flatMap((m) => m.polys.flat().map((p) => p[0]));
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...xs)).toBeLessThanOrEqual(e.length + 0.01);
      const stud = e.members.find((m) => m.role === "stud")!;
      const ys = stud.polys.flat().map((p) => p[1]);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(e.studLength, 3);
    }
    // Openings are where the spec puts them: a door on the front wall
    const front = wallElevation(shed, f, "front")!;
    for (const o of shed.openings.filter((x) => x.wall === "front")) {
      const ro = front.openings.find((x) => x.id === o.id)!.ro;
      expect((ro.s0 + ro.s1) / 2).toBeCloseTo(o.offset, 0);
    }
  });

  it("draws the floor framing from above, within the footprint", () => {
    const p = floorFramingPlan(f);
    expect(p.members.some((m) => m.role === "floor-joist")).toBe(true);
    expect(p.max[0] - p.min[0]).toBeLessThanOrEqual(shed.width + 0.01);
  });

  it("slices the roof at a rafter pair", () => {
    const s = roofSection(f)!;
    expect(s.members.filter((m) => m.role === "rafter").length).toBe(2);
    expect(s.max[1]).toBeGreaterThan(f.roof!.plateTop);
  });

  it("lists every framing piece once, in marked rows", () => {
    const rows = cutList(f.members);
    const listed = rows.reduce((n, r) => n + r.qty, 0);
    expect(listed).toBe(f.members.length);
    expect(new Set(rows.map((r) => r.mark)).size).toBe(rows.length);
    expect(new Set(rows.flatMap((r) => r.ids)).size).toBe(f.members.length);
    expect(markFor(0)).toBe("A");
    expect(markFor(25)).toBe("Z");
    expect(markFor(26)).toBe("AA");
    expect(cutText({ kind: "angle", ends: 2, degrees: 26.565, longPoint: 1, shortPoint: 1 })).toBe("26.6° both ends");
  });
});
