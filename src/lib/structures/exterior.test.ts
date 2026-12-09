import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { cornerBoardWidth, isAccentWall, wallColor, wallSiding } from "@/lib/structures/render/finishes";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, parseSpec, type StructureSpec } from "@/lib/structures/spec";

const build = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  const slabs = buildSurfaces(spec, f);
  return { slabs, t: takeoff(spec, f, slabs) };
};
const withFinishes = (finishes: Partial<StructureSpec["finishes"]>): StructureSpec => ({ ...DEFAULT_SPEC, finishes: { ...DEFAULT_SPEC.finishes, ...finishes } });

describe("accent walls", () => {
  const spec = withFinishes({ perWall: { front: { siding: "lp-lap", color: "sage" } } });

  it("reads each wall's own siding and colour, or the building's", () => {
    expect(wallSiding(spec, "front")).toBe("lp-lap");
    expect(wallSiding(spec, "back")).toBe("t1-11");
    expect(wallColor(spec, "front")).toBe("sage");
    expect(wallColor(spec, "left")).toBe(DEFAULT_SPEC.finishes.sidingColor);
    expect(isAccentWall(spec, "front")).toBe(true);
    expect(isAccentWall(spec, "right")).toBe(false);
  });

  it("marks only the accent wall's siding as its own variant", () => {
    const { slabs } = build(spec);
    expect(slabs.find((s) => s.id === "siding:front")?.finish).toBe("front");
    expect(slabs.filter((s) => s.material === "siding" && s.finish).map((s) => s.id)).toEqual(["siding:front"]);
  });

  it("counts lap boards for the front and panels for the rest", () => {
    const { t } = build(spec);
    const lap = t.lines.find((l) => l.key === "siding-lp-lap")!;
    const panels = t.lines.find((l) => l.key === "siding-t1-11")!;
    expect(lap.detail).toContain("(front wall)");
    expect(panels.detail).toContain("(back, left and right walls)");
    // Fewer T1-11 sheets than with all four walls in panel
    expect(panels.qty).toBeLessThan(build(DEFAULT_SPEC).t.lines.find((l) => l.key === "siding-t1-11")!.qty);
    expect(t.assumptions.some((a) => a.startsWith("Accent walls"))).toBe(true);
  });

  it("puts board and batten walls on LP panels with battens", () => {
    const { t } = build(withFinishes({ perWall: { left: { siding: "board-batten" } } }));
    expect(t.lines.find((l) => l.key === "siding-lp-panel")?.detail).toContain("(left wall)");
    expect(t.lines.find((l) => l.key === "batten")?.qty).toBeGreaterThan(0);
  });

  it("a colour-only accent changes no materials", () => {
    const a = build(withFinishes({ perWall: { back: { color: "charcoal" } } })).t.lines;
    const b = build(DEFAULT_SPEC).t.lines;
    expect(a).toEqual(b);
  });

  it("still parses designs saved before these fields", () => {
    expect(parseSpec(JSON.parse(JSON.stringify(DEFAULT_SPEC)))!.finishes.perWall).toBeUndefined();
  });
});

describe("corner boards", () => {
  it("are 1×4 unless 1×6 is chosen", () => {
    expect(cornerBoardWidth(DEFAULT_SPEC)).toBe(3.5);
    expect(cornerBoardWidth(withFinishes({ cornerBoard: "1x6" }))).toBe(5.5);
  });

  it("draw at the chosen width, as their own material", () => {
    const { slabs } = build(withFinishes({ cornerBoard: "1x6" }));
    const c = slabs.find((s) => s.id === "corner:front:start")!;
    expect(c.material).toBe("corner");
    const us = c.outline.map((p) => p[0]);
    expect(Math.max(...us)).toBeCloseTo(5.5);
  });

  it("move from the 1×4 line to the 1×6 line", () => {
    const narrow = build(DEFAULT_SPEC).t.lines;
    const wide = build(withFinishes({ cornerBoard: "1x6" })).t.lines;
    const qty = (lines: typeof narrow, key: string) => lines.find((l) => l.key === key)?.qty ?? 0;
    expect(qty(wide, "trim-1x4-16")).toBeLessThan(qty(narrow, "trim-1x4-16"));
    expect(qty(wide, "trim-1x6-16")).toBeGreaterThan(qty(narrow, "trim-1x6-16"));
    expect(wide.find((l) => l.key === "trim-1x6-16")?.detail).toContain("corner boards");
  });
});

describe("windows", () => {
  it("get a frame round the glass and a meeting rail", () => {
    const spec = PRESETS["shed-10x12"];
    const { slabs } = build(spec);
    const win = spec.openings.find((o) => o.type === "window")!;
    expect(win).toBeDefined();
    expect(slabs.find((s) => s.id === `window:${win.id}`)?.holes?.length).toBe(1);
    expect(slabs.find((s) => s.id === `rail:${win.id}`)?.material).toBe("window");
  });
});
