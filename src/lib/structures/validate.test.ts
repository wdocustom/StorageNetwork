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
      openings: [{ id: "pop", type: "pop-door", wall: "left", offset: 40, width: 12, height: 14, sill: 4, header: "auto" }],
    };
    const unsupported = validateStructure(spec).errors.filter((e) => e.code === "unsupported").map((e) => e.ref);
    expect(unsupported).toEqual(["kind", "roof", "roof", "walls", "walls", "foundation", "loft", "ramp", "pop"]);
  });

  it("holds wall height to precut studs until the stud table is sourced", () => {
    expect(validateStructure({ ...base, wallHeight: 96 }).errors.map((e) => e.code)).toContain("wall-height");
    expect(validateStructure({ ...base, wallHeight: 104.625 + 4.5, openings: [] }).errors.map((e) => e.code)).not.toContain("wall-height");
  });

  it("warns that a door's sill height is ignored", () => {
    const spec = { ...base, openings: [{ ...base.openings[0], sill: 4 }] };
    expect(validateStructure(spec).warnings.map((w) => w.code)).toContain("door-sill");
  });

  it("blocks purchase on every placeholder rule the design uses", () => {
    const v = validateStructure(base);
    expect(v.ok).toBe(false);
    expect(v.errors.filter((e) => e.code === "unsourced-rule").map((e) => e.ref)).toEqual([
      "stud-height",
      "rough-opening",
      "double-sill",
      "rafter-tie-size",
      "collar-tie",
      "ladder-spacing",
    ]);
    // The owner confirmed the design basis
    expect(v.errors.map((e) => e.code)).not.toContain("design-basis");
  });

  it("only cites the rules a design actually uses", () => {
    const bare = validateStructure({ ...base, openings: [], roof: { ...base.roof, rakeOverhang: 0 } });
    expect(bare.errors.filter((e) => e.code === "unsourced-rule").map((e) => e.ref)).toEqual(["stud-height", "rafter-tie-size", "collar-tie"]);
  });

  it("warns when king studs rest on an assumed wind speed", () => {
    expect(validateStructure(base).warnings.map((w) => w.code)).toContain("wind-assumed");
    const windy = { ...base, site: { ...base.site, windMph: 110, exposure: "B" as const } };
    expect(validateStructure(windy).warnings.map((w) => w.code)).not.toContain("wind-assumed");
  });

  it("adds the plate splice rule when a wall needed one", () => {
    const refs = validateStructure({ ...base, depth: 288 }).errors.map((e) => e.ref);
    expect(refs).toContain("plate-splice-offset");
  });
});
