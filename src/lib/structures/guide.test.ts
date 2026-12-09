import { describe, expect, it } from "vitest";
import { buildSteps } from "@/lib/structures/build-steps";
import { addOpening, setLoft, startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { explode, FLAT, guideFrame, readProgress, slabSteps, stepDirection, stepFromParam, stepWall, wallHinge } from "@/lib/structures/guide";
import { memberSolids } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";

const setup = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  const slabs = buildSurfaces(spec, f);
  return { f, slabs, steps: buildSteps(spec, f, takeoff(spec, f, slabs).lines) };
};

const shed = PRESETS["shed-12x16"];
const designs: [string, StructureSpec][] = [
  ...Object.entries(PRESETS),
  ["lean-to", { ...PRESETS["shed-10x12"], roof: { ...PRESETS["shed-10x12"].roof, style: "lean-to", pitch: 2 } }],
  ["saltbox", { ...shed, roof: { ...shed.roof, style: "saltbox", pitch: 5, saltbox: { steepPitch: 10 } } }],
  ["gambrel", { ...shed, roof: { ...shed.roof, style: "gambrel", pitch: 5, eaveOverhang: 0, gambrel: { lowerPitch: 29, upperPitch: 5, kneeRatio: 0.29 } } }],
  ["loft and barn doors", setLoft(addOpening(shed, "door-barn-sitebuilt", "back").spec, { depth: 48, side: "back" })],
  ["tractor", startCoop(DEFAULT_SPEC, { hens: 6, style: "tractor" })],
  ["walk-in coop", startCoop(DEFAULT_SPEC, { hens: 10, style: "walk-in" })],
];

describe("build guide", () => {
  it.each(designs)("%s: grows step by step to the whole building", (_, spec) => {
    const { f, slabs, steps } = setup(spec);
    let before = -1;
    let skin = -1;
    steps.forEach((s, i) => {
      const g = guideFrame(steps, f.members, slabs, i);
      expect(g.members.length).toBeGreaterThanOrEqual(before);
      expect(g.slabs.length).toBeGreaterThanOrEqual(skin);
      // This step's pieces are on show, and only they are yellow
      expect([...g.fresh].sort()).toEqual([...s.adds].sort());
      const shown = new Set(g.members.map((m) => m.id));
      for (const id of g.fresh) expect(shown.has(id)).toBe(true);
      before = g.members.length;
      skin = g.slabs.length;
    });
    const last = guideFrame(steps, f.members, slabs, steps.length - 1);
    expect(last.members.length).toBe(f.members.length);
    expect(last.slabs.length).toBe(slabs.length);
    expect(last.run).toBe(!!f.run);
  });

  it("puts the skin on at its own step", () => {
    const { f, slabs, steps } = setup(PRESETS["shed-10x12"]);
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    const on = slabSteps(steps, slabs);
    expect(on.get("subfloor")).toBe(at("subfloor"));
    for (const s of slabs.filter((x) => x.material === "roof")) expect(on.get(s.id)).toBe(at("roofing"));
    for (const s of slabs.filter((x) => x.material === "siding")) expect(on.get(s.id)).toBe(at("siding"));
    // Before the siding step the walls are bare frame
    expect(guideFrame(steps, f.members, slabs, at("siding") - 1).slabs.some((s) => s.material === "siding")).toBe(false);
  });

  it("looks at a wall from outside it", () => {
    const { steps } = setup(PRESETS["shed-10x12"]);
    const front = stepDirection(steps.find((s) => s.id === "wall-front")!);
    const left = stepDirection(steps.find((s) => s.id === "wall-left")!);
    expect(front[2]).toBeGreaterThan(0.7);
    expect(left[0]).toBeLessThan(-0.7);
    expect(Math.hypot(...front)).toBeCloseTo(1, 6);
  });

  it("reads deep links and saved progress safely", () => {
    const { steps } = setup(PRESETS["shed-10x12"]);
    expect(stepFromParam("wall-front", steps)).toBe(steps.findIndex((s) => s.id === "wall-front"));
    expect(stepFromParam("2", steps)).toBe(1);
    expect(stepFromParam("0", steps)).toBeNull();
    expect(stepFromParam("nope", steps)).toBeNull();
    expect(readProgress(JSON.stringify({ step: 3, done: ["site", "bogus"] }), steps)).toEqual({ step: 3, done: ["site"] });
    expect(readProgress(JSON.stringify({ step: 999 }), steps).step).toBe(0);
    expect(readProgress("{not json", steps)).toEqual({ step: 0, done: [] });
  });
});

describe("build guide, inside work", () => {
  it("shows the coop's fit-out through the siding", () => {
    const spec = startCoop(DEFAULT_SPEC, { hens: 6, style: "raised" });
    const { f, slabs, steps } = setup(spec);
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    expect(guideFrame(steps, f.members, slabs, at("coop")).seeThrough).toBe(true);
    expect(guideFrame(steps, f.members, slabs, at("roofing")).seeThrough).toBe(false);
    expect(guideFrame(steps, f.members, slabs, at("wall-front")).seeThrough).toBe(false);
  });
});

describe("build guide, walls and exploded view", () => {
  // Rodrigues: turn p about the line through `o` along unit `a` by `t`
  const turn = (p: number[], o: number[], a: number[], t: number) => {
    const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    const c = Math.cos(t);
    const sn = Math.sin(t);
    const d = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
    const x = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
    return [0, 1, 2].map((i) => o[i] + v[i] * c + x[i] * sn + a[i] * d * (1 - c));
  };

  it.each(["front", "back", "left", "right"] as const)("lays the %s wall flat on the deck, inside the building", (wall) => {
    const spec = PRESETS["shed-10x12"];
    const { f, steps } = setup(spec);
    const step = steps.find((s) => s.id === `wall-${wall}`)!;
    expect(stepWall(step)).toBe(wall);
    const { pivot, axis } = wallHinge(spec, f.floor.floorTop, wall);
    const ids = new Set(step.adds);
    let low = Infinity;
    let high = -Infinity;
    let inside = 0;
    let all = 0;
    for (const m of f.members.filter((x) => ids.has(x.id))) {
      for (const sol of memberSolids(m)) for (const p of sol.vertices) {
        const q = turn(p, pivot, axis, FLAT);
        low = Math.min(low, q[1]);
        high = Math.max(high, q[1]);
        all++;
        if (Math.abs(q[0]) <= spec.width / 2 + 0.5 && Math.abs(q[2]) <= spec.depth / 2 + 0.5) inside++;
      }
    }
    // On the deck, not through it, and no thicker than a stud is deep
    expect(low).toBeGreaterThan(f.floor.floorTop - 0.5);
    expect(high - f.floor.floorTop).toBeLessThan(3.5 + 1.6);
    expect(inside / all).toBeGreaterThan(0.95);
  });

  it("pushes pieces out from the middle, the bottom staying put", () => {
    const { f } = setup(PRESETS["shed-10x12"]);
    const out = explode(f.members);
    expect(out).toHaveLength(f.members.length);
    const lowest = Math.min(...f.members.map((m) => m.position[1]));
    expect(Math.min(...out.map((m) => m.position[1]))).toBeCloseTo(lowest, 6);
    const spread = (ms: typeof out) => Math.max(...ms.map((m) => Math.abs(m.position[0])));
    expect(spread(out)).toBeGreaterThan(spread(f.members));
  });
});
