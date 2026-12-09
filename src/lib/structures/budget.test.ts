import { describe, expect, it } from "vitest";
import { budgetBuild } from "@/lib/structures/budget";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { baselineBook } from "@/lib/structures/pricing/pricing";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const book = baselineBook();
const preset = (id: keyof typeof PRESETS) => structuredClone(PRESETS[id]) as StructureSpec;
const issueKeys = (s: StructureSpec) => {
  const v = validateStructure(s, frameStructure(s));
  return new Set([...v.errors, ...v.warnings].map((i) => `${i.code}|${i.ref ?? ""}|${i.code === "unsourced-rule" ? i.message : ""}`));
};

describe("budget build", () => {
  it("costs less for every preset and raises nothing the design doesn't", () => {
    for (const id of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
      const spec = preset(id);
      const b = budgetBuild(spec, book);
      expect(b.changes.length, id).toBeGreaterThan(0);
      expect(b.budgetTotal, id).toBeLessThan(b.total);
      const before = issueKeys(spec);
      for (const k of issueKeys(b.spec)) expect(before.has(k), `${id}: ${k}`).toBe(true);
    }
  });

  it("keeps the look: siding, roofing, colors, size and openings", () => {
    const spec = preset("shed-12x16");
    spec.walls.housewrap = true;
    const b = budgetBuild(spec, book).spec;
    expect(b.walls.siding).toBe(spec.walls.siding);
    expect(b.roof.covering).toBe(spec.roof.covering);
    expect(b.finishes).toEqual(spec.finishes);
    expect([b.width, b.depth, b.wallHeight, b.roof.pitch]).toEqual([spec.width, spec.depth, spec.wallHeight, spec.roof.pitch]);
    expect(b.openings).toEqual(spec.openings);
    expect(b.walls.spacing).toBe(spec.walls.spacing);
  });

  it("doesn't widen the joists past what the subfloor spans", () => {
    const b = budgetBuild(preset("shed-10x12"), book).spec;
    expect(!(b.floor.spacing > 16 && b.floor.subfloor === "ply-5/8")).toBe(true);
    // 24" joists lean on the unsourced panel table, so they're not offered
    expect(b.floor.spacing).toBe(16);
  });

  it("names the size the engine picked", () => {
    const b = budgetBuild(preset("shed-10x12"), book);
    const r = b.changes.find((c) => c.id === "rafter-size");
    expect(r?.to).toBe(`${frameStructure(b.spec).roof!.rafter.replace("x", "×")}, sized for the span`);
  });

  it("has nothing left to change on a budget build", () => {
    const b = budgetBuild(preset("coop-8x8"), book);
    const again = budgetBuild(b.spec, book);
    expect(again.changes).toEqual([]);
    expect(again.budgetTotal).toBe(again.total);
  });

  it("a design with a problem gets no budget change that hides or adds one", () => {
    const spec = preset("shed-10x12");
    spec.roof.rafter = "2x4";
    spec.roof.spacing = 24;
    const before = issueKeys(spec);
    const b = budgetBuild(spec, book);
    for (const k of issueKeys(b.spec)) expect(before.has(k)).toBe(true);
  });
});

describe("panel spans", () => {
  it("flags 5/8 plywood over 24-inch joists, and leans on the placeholder table there only", () => {
    const spec = preset("shed-10x12");
    expect([...issueKeys(spec)].some((k) => k.includes("panel-span"))).toBe(false);
    spec.floor.spacing = 24;
    spec.floor.subfloor = "ply-5/8";
    const v = validateStructure(spec, frameStructure(spec));
    expect(v.errors.some((i) => i.code === "subfloor-span")).toBe(true);
    expect(v.errors.some((i) => i.code === "unsourced-rule" && i.ref === "panel-span")).toBe(true);
  });
});
