import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { updateOpening } from "@/lib/structures/designer/edits";
import { PRESETS } from "@/lib/structures/presets";
import { dimensionChain, fromCorner, nearestCorner, nearestWall, offsetFromCorner, planOpenings, planWalls, wallPoint } from "@/lib/structures/render/plan";

const spec = PRESETS["shed-10x12"]; // 120 wide (x), 144 deep (z)

describe("plan walls", () => {
  it("run from each wall's left end seen from outside, with the inside to the right", () => {
    const w = Object.fromEntries(planWalls(spec).map((x) => [x.id, x]));
    expect(w.front.start).toEqual([-60, 72]);
    expect(w.front.inward).toEqual([0, -1]);
    expect(w.back.start).toEqual([60, -72]);
    expect(w.back.inward).toEqual([0, 1]);
    expect(w.left.start).toEqual([-60, -72]);
    expect(w.left.inward).toEqual([1, 0]);
    expect(w.right.start).toEqual([60, 72]);
    expect(w.right.inward).toEqual([-1, 0]);
    expect(wallPoint(w.front, 30, 10)).toEqual([-30, 82]);
  });

  it("finds the nearest wall and where along it", () => {
    expect(nearestWall(spec, [-20, 80])).toMatchObject({ wall: "front", s: 40 });
    expect(nearestWall(spec, [70, 0])).toMatchObject({ wall: "right", s: 72 });
    expect(nearestWall(spec, [-65, -60])).toMatchObject({ wall: "left", s: 12 });
    expect(nearestWall(spec, [0, -90]).wall).toBe("back");
  });
});

describe("plan openings", () => {
  it("come from the framing, centered on the spec's offset", () => {
    const f = frameStructure(spec);
    const list = planOpenings(spec, f);
    expect(list.length).toBe(spec.openings.length);
    for (const o of list) {
      expect((o.s0 + o.s1) / 2).toBeCloseTo(o.offset, 1);
      expect(o.s1).toBeGreaterThan(o.s0);
    }
  });

  it("an opening the framing turns down is still drawn, so it can be moved", () => {
    const s = { ...spec, openings: spec.openings.map((o) => (o.id === "door" ? { ...o, offset: 80.5 } : o)) };
    const door = planOpenings(s, frameStructure(s)).find((o) => o.id === "door")!;
    expect(door).toMatchObject({ unframed: true, s0: 50.5, s1: 110.5 });
  });

  it("move to another wall where they're dropped", () => {
    const door = spec.openings.find((o) => o.type.startsWith("door"))!;
    const target = nearestWall(spec, [70, 10]);
    const moved = updateOpening(spec, door.id, { wall: target.wall, offset: Math.round(target.s) });
    const o = moved.openings.find((x) => x.id === door.id)!;
    expect(o.wall).toBe("right");
    expect(o.offset).toBe(62);
  });

  it("chain dimensions corner to edges to corner", () => {
    const a = { id: "a", type: "window", wall: "front", offset: 30, s0: 17, s1: 43, swing: "out" } as const;
    const b = { id: "b", type: "window", wall: "front", offset: 90, s0: 77, s1: 103, swing: "out" } as const;
    expect(dimensionChain(120, [b, a])).toEqual([
      { s0: 0, s1: 17, to: "a" },
      { s0: 17, s1: 43, to: "a" },
      { s0: 43, s1: 77, to: "b" },
      { s0: 77, s1: 103, to: "b" },
      { s0: 103, s1: 120, to: "b" },
    ]);
    // Tight to a corner: no zero-length segment
    expect(dimensionChain(120, [{ id: "c", s0: 0, s1: 30 }])).toEqual([
      { s0: 0, s1: 30, to: "c" },
      { s0: 30, s1: 120, to: "c" },
    ]);
  });

  it("places an opening from its nearer corner to its nearer edge", () => {
    const o = { offset: 30, s0: 17, s1: 43 };
    expect(nearestCorner(120, o)).toBe("left");
    expect(fromCorner(120, o, "left")).toBe(17);
    expect(fromCorner(120, o, "right")).toBe(77);
    expect(nearestCorner(120, { offset: 90, s0: 77, s1: 103 })).toBe("right");
    // 10' from the right corner to the edge, on a 16' wall
    const w = { offset: 96, s0: 77, s1: 115 };
    const at = offsetFromCorner(192, w, "right", 120);
    expect(at).toBe(96 - (120 - 77));
    expect(192 - (w.s1 + (at - w.offset))).toBe(120);
    expect(offsetFromCorner(192, w, "left", 24)).toBe(96 + (24 - 77));
  });
});
