import { describe, expect, it } from "vitest";
import { setCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { bearingDirection, critterSkirt, gravelPad, wallFacings } from "@/lib/structures/site";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";

const lines = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  return takeoff(spec, f, buildSurfaces(spec, f)).lines.filter((l) => l.group === "site");
};

describe("facing", () => {
  it("puts north behind a south-facing front", () => {
    expect(bearingDirection("S", 0)).toEqual([0, -1]);
    expect(bearingDirection("S", 180)).toEqual([0, 1]);
    expect(bearingDirection("S", 90)).toEqual([1, 0]);
  });
  it("turns with the building", () => {
    expect(bearingDirection("N", 0)).toEqual([0, 1]);
    expect(bearingDirection("E", 0)).toEqual([1, 0]);
    const [x, z] = bearingDirection("NE", 0);
    expect(x).toBeCloseTo(Math.SQRT1_2);
    expect(z).toBeCloseTo(Math.SQRT1_2);
  });
  it("names each wall's direction", () => {
    expect(wallFacings("S")).toEqual({ front: "S", back: "N", right: "E", left: "W" });
    expect(wallFacings("NE")).toEqual({ front: "NE", back: "SW", right: "NW", left: "SE" });
  });
});

describe("gravel pad", () => {
  it("runs 12 inches past a 10×12 on every side, 4 inches deep", () => {
    const pad = gravelPad(DEFAULT_SPEC)!;
    expect([pad.x, pad.z, pad.depth]).toEqual([144, 168, 4]);
    expect(pad.cubicYards).toBeCloseTo((144 * 168 * 4) / 46656);
    expect(pad.frameCuts).toEqual([144, 144, 161, 161]);
  });
  it("lists stone, fabric and the treated frame", () => {
    const site = lines(DEFAULT_SPEC);
    expect(site.find((l) => l.key === "gravel-crushed")?.qty).toBe(2.1);
    expect(site.find((l) => l.key === "landscape-fabric")?.qty).toBe(168);
    expect(site.find((l) => l.key === "pt-4x4-16")?.qty).toBe(2);
    expect(site.find((l) => l.key === "pt-4x4-12")?.qty).toBe(2);
  });
  it("comes off the list when it's already built", () => {
    const spec = { ...DEFAULT_SPEC, foundation: { ...DEFAULT_SPEC.foundation, existing: true } };
    expect(gravelPad(spec)).toBeNull();
    expect(lines(spec)).toEqual([]);
  });
  it("is only under skids on gravel", () => {
    expect(gravelPad({ ...DEFAULT_SPEC, foundation: { ...DEFAULT_SPEC.foundation, type: "skids" } })).toBeNull();
  });
  it("splits a side longer than any timber sold", () => {
    const pad = gravelPad({ ...DEFAULT_SPEC, depth: 240 })!;
    expect(pad.z).toBe(264);
    const site = lines({ ...DEFAULT_SPEC, depth: 240 });
    const timbers = site.filter((l) => l.key.startsWith("pt-4x4-")).reduce((n, l) => n + l.qty, 0);
    expect(timbers).toBe(2 + 2 * 2);
  });
});

describe("critter skirt", () => {
  const on = (spec: StructureSpec): StructureSpec => ({ ...spec, foundation: { ...spec.foundation, critterSkirt: true } });
  it("laps the frame, drops to grade and runs 24 inches out", () => {
    const s = critterSkirt(on(DEFAULT_SPEC))!;
    expect(s).toMatchObject({ perimeter: 528, drop: 3.5, width: 28.5, apron: 24 });
    expect(s.sqFt).toBeCloseTo((528 * 28.5 + 4 * 24 * 24) / 144);
    expect(lines(on(DEFAULT_SPEC)).find((l) => l.key === "hardware-cloth-skirt")?.qty).toBe(121);
  });
  it("is off unless asked for", () => {
    expect(critterSkirt(DEFAULT_SPEC)).toBeNull();
  });
  it("has no place under a raised coop", () => {
    const raised = setCoop(on(PRESETS["coop-8x8"]), { style: "raised" });
    expect(raised.foundation.type).toBe("legs");
    expect(critterSkirt(raised)).toBeNull();
  });
  it("tells a portable coop to lift it before a move", () => {
    const portable = on(PRESETS["coop-4x6-portable"]);
    expect(lines(portable).find((l) => l.key === "hardware-cloth-skirt")?.detail).toContain("lift it before a move");
  });
  it("stays on when a coop changes style between skids", () => {
    const walkIn = setCoop(on(PRESETS["coop-4x6-portable"]), { style: "walk-in" });
    expect(walkIn.foundation.critterSkirt).toBe(true);
  });
});
