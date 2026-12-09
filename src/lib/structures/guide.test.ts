import { describe, expect, it } from "vitest";
import { buildSteps } from "@/lib/structures/build-steps";
import { startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { guideFrame, readProgress, slabSteps, stepDirection, stepFromParam } from "@/lib/structures/guide";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";

const setup = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  const slabs = buildSurfaces(spec, f);
  return { f, slabs, steps: buildSteps(spec, f, takeoff(spec, f, slabs).lines) };
};

const designs: [string, StructureSpec][] = [
  ...Object.entries(PRESETS),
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
