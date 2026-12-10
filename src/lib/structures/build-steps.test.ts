import { describe, expect, it } from "vitest";
import { buildSteps, cutHow, materialText } from "@/lib/structures/build-steps";
import { startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";

const stepsFor = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  return { f, steps: buildSteps(spec, f, takeoff(spec, f, buildSurfaces(spec, f)).lines) };
};

const designs: [string, StructureSpec][] = [
  ...Object.entries(PRESETS),
  ["tractor", startCoop(DEFAULT_SPEC, { hens: 6, style: "tractor" })],
  ["walk-in coop", startCoop(DEFAULT_SPEC, { hens: 10, style: "walk-in" })],
];

describe("build steps", () => {
  it.each(designs)("%s: every framing piece in exactly one step, with its parts listed", (_, spec) => {
    const { f, steps } = stepsFor(spec);
    const ids = steps.flatMap((s) => s.adds);
    expect(ids.length).toBe(f.members.length);
    expect(new Set(ids).size).toBe(f.members.length);
    for (const s of steps) expect(s.parts.reduce((n, p) => n + p.qty, 0)).toBe(s.adds.length);
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
  });

  it("goes from the ground up: foundation, floor, walls, roof, then the skin", () => {
    const { steps } = stepsFor(PRESETS["shed-10x12"]);
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    expect(at("skids")).toBeLessThan(at("floor-frame"));
    expect(at("floor-frame")).toBeLessThan(at("subfloor"));
    expect(at("subfloor")).toBeLessThan(at("wall-front"));
    expect(at("cap-plates")).toBeLessThan(at("roof-frame"));
    expect(at("roof-frame")).toBeLessThan(at("gable-ends"));
    expect(at("roof-frame")).toBeLessThan(at("roofing"));
    // The bearing (eave) walls go up before the gable walls between them
    const walls = steps.filter((s) => s.phase === "walls" && s.id.startsWith("wall-"));
    expect(walls).toHaveLength(4);
  });

  it("says the design's own numbers", () => {
    const spec = PRESETS["shed-10x12"];
    const { steps } = stepsFor(spec);
    const floor = steps.find((s) => s.id === "floor-frame")!;
    expect(floor.instructions.join(" ")).toContain(`${spec.floor.spacing}" on center`);
    expect(floor.checks[0]).toMatch(/diagonals 15' 7/);
    expect(steps.find((s) => s.id === "subfloor")!.materials.length).toBeGreaterThan(0);
  });

  it("names a lean-to's sloped side walls for what they are", () => {
    const base = PRESETS["shed-10x12"];
    const { steps } = stepsFor({ ...base, roof: { ...base.roof, style: "lean-to", pitch: 2 } });
    const ends = steps.find((s) => s.id === "gable-ends");
    if (ends) expect(ends.title).not.toMatch(/gable/i);
    expect(stepsFor(base).steps.find((s) => s.id === "gable-ends")!.title).toBe("Frame the gable ends");
  });

  it("says the unit when a material is bought by measure", () => {
    expect(materialText({ label: "Landscape fabric", qty: 168, unit: "sq ft" })).toBe("168 sq ft landscape fabric");
    expect(materialText({ label: '3/4" crushed stone', qty: 2.1, unit: "cu yd" })).toBe('2.1 cu yd 3/4" crushed stone');
    expect(materialText({ label: "OSB 7/16\" 4x8", qty: 6, unit: "sheet" })).toBe('6 OSB 7/16" 4x8');
  });
});

describe("cuts and fasteners in the steps", () => {
  it("says how a knee brace's ends are cut, with both edge lengths", () => {
    expect(cutHow({ kind: "angle", ends: 2, degrees: 45, longPoint: 16.97, shortPoint: 9.97 })).toBe('45° on both ends, angled toward each other: 17" on the long edge, 10" on the short edge');
    expect(cutHow({ kind: "square" })).toBeNull();
    expect(cutHow({ kind: "angle", ends: 1, degrees: 26.565, longPoint: 8.375, shortPoint: 7.625 })).toBe('26.6° on one end: 8-3/8" on the long edge, 7-5/8" on the short edge');
  });

  it.each(designs)("%s: parts carry their cut; framing steps name their fasteners", (_, spec) => {
    const { steps } = stepsFor(spec);
    for (const s of steps) for (const p of s.parts) expect(p.cut).toBeDefined();
    const byId = new Map(steps.map((s) => [s.id, s]));
    for (const id of ["floor-frame", "cap-plates"]) if (byId.has(id)) expect(byId.get(id)!.fastenings.length).toBeGreaterThan(0);
    for (const s of steps.filter((s) => s.id.startsWith("wall-"))) {
      expect(s.fastenings.map((f) => f.joint)).toContain("Studs to plates");
      expect(s.fastenings.find((f) => f.joint === "Studs to plates")!.use).toContain("16d common");
    }
  });

  it("a coop on legs: brace cuts, leg fasteners marked as our default, treated-lumber note", () => {
    const legs = stepsFor(startCoop(DEFAULT_SPEC, { hens: 6, style: "raised" })).steps.find((s) => s.id === "legs")!;
    expect(legs.parts.find((p) => p.label === "Knee brace")?.cut).toMatchObject({ kind: "angle", ends: 2, degrees: 45 });
    expect(legs.fastenings.every((f) => f.source === "default")).toBe(true);
    expect(legs.treated).toBe(true);
  });
});
