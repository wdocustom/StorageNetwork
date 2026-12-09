import { describe, expect, it } from "vitest";
import { PRESETS } from "@/lib/structures/presets";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const base = PRESETS["shed-12x16"];

describe("validateStructure", () => {
  it("says what isn't available yet", () => {
    const spec: StructureSpec = {
      ...base,
      kind: "coop",
      roof: { ...base.roof, style: "lean-to", framing: "trusses" },
      walls: { ...base.walls, stud: "2x6", corners: "california" },
      foundation: { ...base.foundation, type: "slab" },
      loft: { depth: 48, side: "back" },
      ramp: { wall: "front", width: 48 },
      openings: [{ id: "pop", type: "pop-door", wall: "left", offset: 40, width: 12, height: 14, sill: 4, header: "auto", swing: "out" }],
    };
    const errors = validateStructure(spec).errors;
    expect(errors.filter((e) => e.code === "unsupported").map((e) => e.ref)).toEqual(["roof", "walls", "foundation", "loft"]);
    // A coop with no flock set
    expect(errors.map((e) => e.code)).toContain("coop-missing");
  });

  it("coops: tractors and runs are framed; legs only under a raised coop or a tractor", () => {
    const coop = PRESETS["coop-8x8"];
    const unsupported = (spec: StructureSpec) => validateStructure(spec).errors.filter((e) => e.code === "unsupported").map((e) => e.message);
    expect(unsupported(coop)).toEqual([]);
    // A tractor is framed, but needs its run and legs
    const tractor = { ...coop, coop: { ...coop.coop!, style: "tractor" as const, run: undefined } };
    expect(unsupported(tractor)).toEqual([]);
    expect(validateStructure(tractor).errors.map((e) => e.code)).toEqual(expect.arrayContaining(["tractor-run", "tractor-legs"]));
    expect(unsupported({ ...coop, coop: { ...coop.coop!, run: { length: 120, height: 72, side: "front", roof: "cloth", apron: "buried", door: true } } })).toEqual([]);
    expect(unsupported({ ...base, foundation: { ...base.foundation, type: "legs" } })[0]).toMatch(/Legs/);
    // A raised coop must stand on legs
    const raised = PRESETS["coop-4x8"];
    expect(validateStructure({ ...raised, foundation: { ...raised.foundation, type: "gravel-skids" } }).errors.map((e) => e.code)).toContain("coop-style");
    // Coop openings belong on coops
    expect(validateStructure({ ...base, openings: [...base.openings, { id: "pop", type: "pop-door", wall: "left", offset: 40, width: 12, height: 14, sill: 3, header: "auto", swing: "out" }] }).errors.map((e) => e.code)).toContain("coop-opening");
  });

  it("holds wall height to IRC Table R602.3(5)", () => {
    const codes = (spec: StructureSpec) => validateStructure(spec).errors.map((e) => e.code);
    // 2×4 bearing walls: 10 ft laterally unsupported
    expect(codes({ ...base, wallHeight: 120 })).not.toContain("wall-height");
    expect(codes({ ...base, wallHeight: 121 })).toContain("wall-height");
    // Gable-end walls: the wall plus its tallest gable stud, 14 ft. At 18/12
    // a 12 ft wide shed's gable studs alone are over 100".
    const steep = validateStructure({ ...base, roof: { ...base.roof, pitch: 18 } }).errors.filter((e) => e.code === "wall-height");
    expect(steep.map((e) => e.message).join()).toMatch(/gable-end walls/);
  });

  it("warns that a door's sill height is ignored", () => {
    const spec = { ...base, openings: [{ ...base.openings[0], sill: 4 }] };
    expect(validateStructure(spec).warnings.map((w) => w.code)).toContain("door-sill");
  });

  it("has no placeholder left: the presets validate", () => {
    const v = validateStructure(base);
    expect(v.errors).toEqual([]);
    expect(v.ok).toBe(true);
  });

  it("blocks on a door that isn't a MIDCO size, and warns on a window that isn't stock", () => {
    const door = { ...base.openings[0], width: 36, height: 80 };
    expect(validateStructure({ ...base, openings: [door] }).errors.map((e) => e.code)).toContain("door-size");
    const odd = { ...base.openings[1], width: 25 };
    const v = validateStructure({ ...base, openings: [base.openings[0], odd] });
    expect(v.warnings.map((w) => w.code)).toContain("window-size");
    expect(v.ok).toBe(true);
  });

  it("only cites the rules a design actually uses", () => {
    const bare = validateStructure({ ...base, openings: [], roof: { ...base.roof, rakeOverhang: 0 } });
    expect(bare.errors.filter((e) => e.code === "unsourced-rule").map((e) => e.ref)).toEqual([]);
  });

  it("warns when king studs rest on an assumed wind speed", () => {
    expect(validateStructure(base).warnings.map((w) => w.code)).toContain("wind-assumed");
    const windy = { ...base, site: { ...base.site, windMph: 110, exposure: "B" as const } };
    expect(validateStructure(windy).warnings.map((w) => w.code)).not.toContain("wind-assumed");
  });

  it("splices long plates on the sourced 24\" lap without citing a placeholder", () => {
    const v = validateStructure({ ...base, depth: 288 });
    expect(v.errors.map((e) => e.ref)).not.toContain("plate-splice-offset");
    expect(v.errors.map((e) => e.code)).not.toContain("plate-splice");
  });
});
