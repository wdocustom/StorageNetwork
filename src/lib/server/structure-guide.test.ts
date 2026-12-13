import { describe, expect, it } from "vitest";
import { buildSteps } from "@/lib/structures/build-steps";
import { frameStructure } from "@/lib/structures/framing";
import { generatePlansPdf } from "@/lib/structures/plans-pdf";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { progressSteps, structureGuideData, structurePlansData } from "./structure-guide";

const presets = Object.entries(PRESETS) as [string, StructureSpec][];

describe("structure guide data (server)", () => {
  it.each(presets)("%s: the guide's steps match the engine's, resolved", (_id, spec) => {
    const framing = frameStructure(spec);
    const engine = buildSteps(spec, framing, takeoff(spec, framing, buildSurfaces(spec, framing)).lines);
    const data = structureGuideData(spec);
    expect(data.steps.map((s) => s.id)).toEqual(engine.map((s) => s.id));
    expect(data.steps.map((s) => s.instructions)).toEqual(engine.map((s) => s.instructions));
    const marks = new Set(data.rows.map((r) => r.mark));
    const ids = new Set(data.rows.flatMap((r) => r.ids));
    for (const s of data.steps) {
      // Sheets are resolved to codes, never left as "wall:front"
      if (s.sheet) expect(s.sheet).toMatch(/^[A-Z]\d+$/);
      for (const p of s.parts) expect(marks.has(p.mark)).toBe(true);
      for (const id of s.adds) expect(ids.has(id)).toBe(true);
      for (const m of s.materials) expect(typeof m).toBe("string");
    }
    for (const mark of Object.keys(data.cuts)) expect(marks.has(mark)).toBe(true);
  });

  it.each(presets)("%s: the guide's data is plain JSON and small", (_id, spec) => {
    const data = structureGuideData(spec);
    const json = JSON.stringify(data);
    expect(JSON.parse(json)).toEqual(data);
    expect(json.length).toBeLessThan(400_000);
  });

  it.each(presets)("%s: the plans draw from the server's data", (_id, spec) => {
    const data = structurePlansData(spec);
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    expect(data.walls.map((w) => w.code)).toEqual(data.walls.map((_, i) => `S${i + 2}`));
    expect(data.rows.length).toBeGreaterThan(0);
    const framing = frameStructure(data.spec);
    const doc = generatePlansPdf({
      name: "Test",
      headline: "Test",
      spec: data.spec,
      framing,
      data,
      image: null,
      materials: takeoff(data.spec, framing, buildSurfaces(data.spec, framing)).lines,
      groupLabels: {},
      unverified: [],
      link: "https://storage-network.app/designs/abc",
      date: "Dec 13, 2026",
    });
    expect(doc.getNumberOfPages()).toBeGreaterThan(data.steps.length);
  });

  it("names progress steps as the guide does", () => {
    const spec = PRESETS["shed-10x12"] as StructureSpec;
    expect(progressSteps(spec).map((s) => s.id)).toEqual(structureGuideData(spec).steps.map((s) => s.id));
  });
});
