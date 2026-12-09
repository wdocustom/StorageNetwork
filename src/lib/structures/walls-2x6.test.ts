import { describe, expect, it } from "vitest";
import { precutFor } from "@/lib/structures/catalog";
import { frameStructure } from "@/lib/structures/framing";
import { overlappingMembers } from "@/lib/structures/members";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const twoBySix = (spec: StructureSpec, spacing: 16 | 24 = spec.walls.spacing): StructureSpec => ({ ...spec, walls: { ...spec.walls, stud: "2x6", spacing } });

describe("precut studs", () => {
  it("match the wall's stud size, not just the length", () => {
    expect(precutFor(92.625, "2x4")).toBe("stud-92-5/8");
    expect(precutFor(92.625, "2x6")).toBeNull();
  });
});

describe("2×6 walls", () => {
  for (const id of ["shed-8x10", "shed-10x12", "shed-12x16"] as const) {
    for (const spacing of [16, 24] as const) {
      it(`frame the ${id} at ${spacing}" with 2×6 studs and nothing clashing`, () => {
        const spec = twoBySix(PRESETS[id], spacing);
        const f = frameStructure(spec);
        const studs = f.members.filter((m) => m.assembly.startsWith("wall:") && ["stud", "corner-stud", "king-stud", "jack-stud", "bottom-plate", "top-plate", "cap-plate"].includes(m.role));
        expect(studs.length).toBeGreaterThan(0);
        expect(new Set(studs.map((m) => m.stock))).toEqual(new Set(["2x6"]));
        expect(f.members.filter((m) => m.role === "gable-stud").every((m) => m.stock === "2x6")).toBe(true);
        expect(overlappingMembers(f.members)).toEqual([]);
        expect(validateStructure(spec).errors).toEqual([]);
      });
    }
  }

  it("are 5-1/2 inches deep", () => {
    const f = frameStructure(twoBySix(PRESETS["shed-10x12"]));
    const front = f.members.filter((m) => m.assembly === "wall:front" && m.role === "stud");
    expect(front.length).toBeGreaterThan(0);
    for (const m of front) expect(m.width).toBe(5.5);
  });

  it("list 2×6 boards and no 2×4 precuts, and say what the deeper wall changes", () => {
    const spec = twoBySix(PRESETS["shed-10x12"]);
    const f = frameStructure(spec);
    const t = takeoff(spec, f, buildSurfaces(spec, f));
    expect(t.lines.some((l) => l.key === "stud-92-5/8")).toBe(false);
    expect(t.lines.some((l) => l.key.startsWith("2x6-") && l.group === "walls")).toBe(true);
    expect(t.assumptions.some((a) => a.startsWith("2×6 walls"))).toBe(true);
  });
});
