import { describe, expect, it } from "vitest";
import { addRun, resolveRunConflicts, setRun, startCoop, updateOpening } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";

const clashes = (s: StructureSpec) => frameStructure(s).run?.conflicts.map((c) => [c.id, c.kind]) ?? [];
const errors = (s: StructureSpec) => frameStructure(s).issues.filter((i) => i.level === "error").map((i) => i.code);
/** A run put on as it was before the clash checks: straight onto the spec */
const rawRun = (s: StructureSpec, run: NonNullable<NonNullable<StructureSpec["coop"]>["run"]>): StructureSpec => ({ ...s, coop: { ...s.coop!, run } });

describe("what the run clashes with", () => {
  it("finds a people door on the run's wall, a top rail across a vent, and a pop door above the rail", () => {
    const walkIn = rawRun(PRESETS["coop-8x8"], { side: "front", length: 96, height: 84, roof: "cloth", apron: "buried", door: true });
    expect(clashes(walkIn)).toEqual([["door", "door"]]);
    expect(errors(walkIn)).toContain("run-conflict");
    const raised = rawRun(PRESETS["coop-4x8"], { side: "left", length: 96, height: 84, roof: "cloth", apron: "buried", door: true });
    expect(clashes(raised)).toEqual([["vent-left", "rail"]]);
    const low = rawRun(PRESETS["coop-4x8"], { side: "left", length: 96, height: 40, roof: "cloth", apron: "buried", door: true });
    expect(clashes(low)).toContainEqual(["pop-door", "above"]);
  });
  it("is clear when only the pop door opens into it", () => {
    const s = rawRun(PRESETS["coop-4x8"], { side: "left", length: 96, height: 66, roof: "cloth", apron: "buried", door: true });
    expect(clashes(s)).toEqual([]);
  });
});

describe("putting it right", () => {
  it("every new coop starts clear, whatever its style and flock", () => {
    for (const style of ["raised", "walk-in", "tractor"] as const)
      for (const hens of [4, 6, 10, 20]) {
        const s = startCoop(DEFAULT_SPEC, { hens, style });
        expect(clashes(s), `${style} ${hens}`).toEqual([]);
      }
  });
  it("moves a walk-in's people door off the run's wall, and says so", () => {
    const walkIn = rawRun(PRESETS["coop-8x8"], { side: "front", length: 96, height: 84, roof: "cloth", apron: "buried", door: true });
    const r = resolveRunConflicts(walkIn);
    expect(clashes(r.spec)).toEqual([]);
    expect(r.spec.openings.find((o) => o.id === "door")!.wall).not.toBe("front");
    expect(r.fixes[0]).toMatch(/^Moved the door to the \w+ wall/);
    expect(errors(r.spec).filter((c) => c !== "unsourced-rule")).toEqual(errors(walkIn).filter((c) => c !== "unsourced-rule" && c !== "run-conflict"));
  });
  it("brings the run down under a vent, or up over the pop door", () => {
    const raised = resolveRunConflicts(rawRun(PRESETS["coop-4x8"], { side: "left", length: 96, height: 84, roof: "cloth", apron: "buried", door: true }));
    expect(raised.spec.coop!.run!.height).toBeLessThan(84);
    expect(clashes(raised.spec)).toEqual([]);
    const low = resolveRunConflicts(rawRun(PRESETS["coop-4x8"], { side: "left", length: 96, height: 40, roof: "cloth", apron: "buried", door: true }));
    expect(low.spec.coop!.run!.height).toBeGreaterThan(40);
    expect(clashes(low.spec)).toEqual([]);
  });
  it("puts right a door moved onto the run's wall", () => {
    const s = addRun(PRESETS["coop-4x8"]);
    const moved = updateOpening(s, "cleanout", { wall: s.coop!.run!.side });
    expect(clashes(moved).map(([, k]) => k)).toContain("covered");
    const r = resolveRunConflicts(moved);
    expect(clashes(r.spec)).toEqual([]);
    expect(r.spec.openings.find((o) => o.id === "cleanout")!.wall).not.toBe(s.coop!.run!.side);
  });
  it("leaves a design with nothing to put right alone", () => {
    const s = setRun(addRun(PRESETS["coop-4x8"]), { length: 72 });
    expect(resolveRunConflicts(s)).toEqual({ spec: s, fixes: [] });
  });
});
