// Coop options: the mesh on vents and run, a clear run roof, and how the
// pop door opens.

import { describe, expect, it } from "vitest";
import { addRun, setCoop, setRun } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { overlappingMembers } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { parseSpec, type StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const lines = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  return takeoff(spec, f, buildSurfaces(spec, f));
};
const coop = addRun(PRESETS["coop-8x8"]);

describe("mesh", () => {
  it("chicken wire is a warning on vents and run; hardware cloth isn't", () => {
    const warn = (s: StructureSpec) => validateStructure(s).warnings.map((w) => w.code);
    expect(warn(coop)).not.toContain("mesh-predators");
    expect(warn(setCoop(coop, { mesh: "1/4-hardware-cloth" }))).not.toContain("mesh-predators");
    expect(warn(setCoop(coop, { mesh: "chicken-wire" }))).toContain("mesh-predators");
  });

  it('the vents and run take the mesh chosen; the apron stays 1/2" cloth', () => {
    const t = lines(setCoop(coop, { mesh: "1/4-hardware-cloth" }));
    expect(t.lines.find((l) => l.key === "hardware-cloth")!.label).toBe('1/4" hardware cloth');
    expect(t.lines.find((l) => l.key === "run-cloth")!.label).toBe('1/4" hardware cloth');
    expect(t.lines.find((l) => l.key === "run-apron")!.label).toMatch(/^1\/2" hardware cloth/);
    expect(lines(coop).lines.find((l) => l.key === "run-cloth")!.label).toBe('1/2" hardware cloth, 19 gauge');
  });

  it("is sourced, so it adds no unsourced-rule error", () => {
    expect(validateStructure(coop).errors.map((e) => e.ref)).not.toContain("mesh");
  });

  it("older designs without it still open, and it round-trips", () => {
    expect(meshOrDefault(parseSpec(JSON.stringify(PRESETS["coop-8x8"])))).toBe("1/2-hardware-cloth");
    expect(parseSpec(JSON.stringify(setCoop(coop, { mesh: "chicken-wire", popDoorOpener: "cord" }))).coop).toMatchObject({ mesh: "chicken-wire", popDoorOpener: "cord" });
  });
});

const meshOrDefault = (s: StructureSpec) => s.coop?.mesh ?? "1/2-hardware-cloth";

describe("clear run roof", () => {
  const clear = setRun(coop, { roof: "clear" });

  it("slopes like the metal roof and frames cleanly", () => {
    const f = frameStructure(clear);
    expect(f.run!.drop).toBeCloseTo(frameStructure(setRun(coop, { roof: "solid" })).run!.drop);
    expect(f.run!.panels.filter((p) => p.kind === "clear")).toHaveLength(1);
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("lists clear panels and their screws, and reports its placeholder rule", () => {
    const keys = lines(clear).lines.map((l) => l.key);
    expect(keys.some((k) => k.startsWith("clear-panel-") && k !== "clear-panel-screws")).toBe(true);
    expect(keys).toContain("clear-panel-screws");
    expect(keys.some((k) => k.startsWith("metal-panel-"))).toBe(false);
    expect(validateStructure(clear).errors.map((e) => e.ref)).toContain("clear-panel");
  });
});

describe("pop door opener", () => {
  it("by hand: a slide track or hinges", () => {
    expect(lines(coop).lines.map((l) => l.key)).toContain("pop-door-track");
  });

  it("pull cord: a slide track plus cord and pulleys, from outside the run", () => {
    const t = lines(setCoop(coop, { popDoorOpener: "cord" }));
    expect(t.lines.map((l) => l.key)).toEqual(expect.arrayContaining(["pop-door-track", "pop-door-cord"]));
    expect(t.lines.find((l) => l.key === "pop-door-cord")!.detail).toMatch(/outside the run/);
  });

  it("automatic: an opener, and a note that it needs power", () => {
    const t = lines(setCoop(coop, { popDoorOpener: "automatic" }));
    const keys = t.lines.map((l) => l.key);
    expect(keys).toContain("pop-door-auto");
    expect(keys).not.toContain("pop-door-track");
    expect(t.assumptions.some((a) => /power/.test(a))).toBe(true);
  });
});
