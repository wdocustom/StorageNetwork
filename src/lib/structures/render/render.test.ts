import { describe, expect, it } from "vitest";
import { coopOpenings } from "@/lib/structures/framing/coop";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { groupMembers } from "@/lib/structures/render/instances";
import { SIDING_THICKNESS, buildSurfaces, wallFrame } from "@/lib/structures/render/surfaces";
import { swatchHex, SIDING_COLORS } from "@/lib/structures/render/finishes";
import { cross } from "@/lib/structures/geometry";
import { WALL_IDS } from "@/lib/structures/spec";
import { insideCamera } from "@/lib/structures/render/inside";

describe("instancing", () => {
  it("every member is drawn once, from far fewer shapes", () => {
    for (const spec of Object.values(PRESETS)) {
      const { members } = frameStructure(spec);
      const groups = groupMembers(members);
      const ids = groups.flatMap((g) => g.instances.map((i) => i.id));
      expect(ids.sort()).toEqual(members.map((m) => m.id).sort());
      // A few dozen draw calls, not hundreds. A small coop has more one-off
      // pieces than a shed, so it is held to a few dozen, not a third.
      expect(groups.length).toBeLessThan(Math.max(members.length / 3, 48));
    }
  });

  it("members of one shape share it exactly", () => {
    const groups = groupMembers(frameStructure(PRESETS["shed-12x16"]).members);
    const rafters = groups.filter((g) => g.shape.profile && g.instances.length > 1);
    // The common rafters (both sides) are one shape
    expect(rafters.length).toBeGreaterThan(0);
    const treated = groups.filter((g) => g.look === "treated");
    // Skids and the floor frame are treated
    expect(treated.length).toBeGreaterThan(0);
  });
});

describe("surfaces", () => {
  it("wall planes face out", () => {
    const spec = PRESETS["shed-10x12"];
    const out = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0] } as const;
    for (const w of WALL_IDS) {
      const f = wallFrame(spec, w);
      expect(cross(f.u, f.v).map((x) => x + 0)).toEqual([...out[w]]);
    }
  });

  it("siding has one hole per opening on its wall", () => {
    for (const spec of Object.values(PRESETS)) {
      const slabs = buildSurfaces(spec, frameStructure(spec));
      for (const w of WALL_IDS) {
        const siding = slabs.find((s) => s.id === `siding:${w}`)!;
        // A coop's walls also frame its nest bank
        expect(siding.holes ?? []).toHaveLength([...spec.openings, ...coopOpenings(spec)].filter((o) => o.wall === w).length);
        expect(siding.n1 - siding.n0).toBe(SIDING_THICKNESS);
      }
    }
  });

  it("10×12 roof: sheathing runs from the ridge line to the tails and out to the rake", () => {
    const spec = PRESETS["shed-10x12"];
    const framing = frameStructure(spec);
    const slabs = buildSurfaces(spec, framing);
    const sheet = slabs.find((s) => s.id === "sheathing:right")!;
    // 6/12: (60 + 12) / cos(26.565°) = 72 × √5 / 2
    expect(sheet.outline[2][0]).toBeCloseTo((72 * Math.sqrt(5)) / 2, 9);
    // 144 + 2 × 6 rake
    expect(sheet.outline[2][1]).toBe(156);
    expect(sheet.n1).toBe(7 / 16);
    // The ridge line is the common rafter's top edge extended to x = 0
    const roof = framing.roof!;
    expect(sheet.frame.origin[1]).toBeCloseTo(roof.plateTop + roof.commonRafter.plumbDepth + 60 * 0.5, 9);
    expect(slabs.filter((s) => s.material === "roof")).toHaveLength(2);
  });

  it("doors get slabs, French doors two; windows glass and a sill", () => {
    const spec = PRESETS["shed-12x16"];
    const slabs = buildSurfaces(spec, frameStructure(spec));
    expect(slabs.filter((s) => s.id.startsWith("door:door:"))).toHaveLength(2);
    expect(slabs.filter((s) => s.material === "glass")).toHaveLength(2);
    expect(slabs.filter((s) => s.id.endsWith(":sill"))).toHaveLength(2);
  });

  it("an unknown colour id falls back to the first swatch", () => {
    expect(swatchHex(SIDING_COLORS, "sage")).toBe("#8a9a7b");
    expect(swatchHex(SIDING_COLORS, "plaid")).toBe(SIDING_COLORS[0].hex);
  });
});

describe("inside view", () => {
  it("stands inside the front wall at eye height, looking at the back wall", () => {
    // 10×12 shed: 144" deep, 2×4 walls (3-1/2"), 97-1/8" walls, floor top
    // 9.71875". Eye: the lower of 62" and 62% of 97.125" (60.2175")
    const spec = PRESETS["shed-10x12"];
    const { eye, look } = insideCamera(spec, 9.71875);
    expect(eye[0]).toBe(0);
    expect(eye[1]).toBeCloseTo(9.71875 + 60.2175, 6);
    // 18" in from the inside face of the front wall: 72 − 3.5 − 18
    expect(eye[2]).toBeCloseTo(50.5, 6);
    expect(look[2]).toBeCloseTo(-72 + 3.5, 6);
    expect(look[1]).toBeLessThan(eye[1]);
  });

  it("stoops in a short coop and stays inside a small one", () => {
    // 4×6½ portable: 60" walls, 78" deep: eye 62% of 60" = 37.2" up; 15% of 71" inside = 10.65" in
    const spec = PRESETS["coop-4x6-portable"];
    const { eye } = insideCamera(spec, 9.71875);
    expect(eye[1]).toBeCloseTo(9.71875 + 37.2, 6);
    expect(eye[2]).toBeCloseTo(39 - 3.5 - 10.65, 6);
    expect(eye[2]).toBeLessThan(39 - 3.5);
  });
});
