import { describe, expect, it } from "vitest";
import { braceLayout2x4, installerBraceLayout, computeMaterials, getStepsForConfig, railTopMarks2x4, resolveTokens, upright2x4 } from "./assemblySteps";

describe("assembly steps", () => {
  it("keeps the installer default (plywood rails) unchanged", () => {
    const steps = getStepsForConfig({ hasWheels: true, hasTop: true, toteType: "HDX" });
    expect(steps.map((s) => s.id)).toContain("install-back-supports");
    const rip = steps.find((s) => s.id === "rip-rails")!;
    expect(rip.title).toBe("Rip the Plywood Rails");
    const ladders = steps.find((s) => s.id === "build-ladders")!;
    expect(ladders.screwType?.label).toBe('#9 × 1-5/8" Star Drive');
    const config = { hasWheels: true, hasTop: true, toteType: "HDX" as const };
    expect(computeMaterials(steps[0], 4, 4, config)).toEqual([{ name: "2×4 × 8' Studs", qty: "10", detail: 'Cut to 64"' }]);
    expect(resolveTokens("Space at OPENING_SPAN, plates PLATE_LENGTH", 4, 4, config)).toBe('Space at 19-3/4", plates 86-1/2"');
  });

  it("swaps in 2×4-rail steps without changing ids", () => {
    const plywood = getStepsForConfig({ hasWheels: false, hasTop: false });
    const twoByFour = getStepsForConfig({ hasWheels: false, hasTop: false, rails: "2x4" });
    expect(twoByFour.map((s) => s.id)).toEqual(plywood.map((s) => s.id));
    const config = { hasWheels: false, hasTop: false, rails: "2x4" as const };
    expect(resolveTokens("OPENING_SPAN / PLATE_LENGTH / UPRIGHT_HEIGHT", 4, 4, config)).toBe('21" / 91-1/2" / 63-1/2"');
  });

  it("braces 2×4-rail frames with ripped 2×4s right after the top plates", () => {
    const config = { hasWheels: true, hasTop: false, rails: "2x4" as const };
    const steps = getStepsForConfig(config);
    const ids = steps.map((s) => s.id);
    expect(ids.indexOf("install-back-supports")).toBe(ids.indexOf("attach-top-plates") + 1);
    const brace = steps[ids.indexOf("install-back-supports")];
    expect(brace.title).toBe("Install Back Braces");
    expect(brace.screwType?.label).toBe('#9 × 3" Star Drive');
    expect(brace.partStates.backSupports).toBe("visible");
    expect(steps[ids.indexOf("attach-top-plates")].partStates.backSupports).toBe("hidden");
    expect(computeMaterials(brace, 4, 4, config).map((m) => [m.name, m.qty])).toEqual([
      ["2×4 Back Braces", "4"],
      ['#9 × 3" Screws', "16"],
    ]);
    const text = resolveTokens(brace.instruction, 4, 4, config);
    expect(text).toContain('Use 4 of your 30" ripped pieces as-is — square ends, no angle cuts');
    expect(text).toContain("crosses the next upright");
    expect(text).toContain("1 into the plate, 2 into the upright it crosses and 1 into the end upright");
    expect(text).not.toMatch(/45°|BACK_BRACE_LAYOUT|BRACE_SCREWS|middle upright/);
    expect(resolveTokens(brace.instruction, 6, 4, config)).toContain("add 2 more the same way from the middle upright");
    // 4×4: 32 rails + 4 braces = 36 pieces = 6 boards
    const rip = steps[ids.indexOf("rip-rails")];
    expect(computeMaterials(rip, 4, 4, config).find((m) => m.name === "2×4 × 8' Boards")?.qty).toBe("6");
  });

  it("lays uncut 2×4 braces across the next upright, plate to plate on 1-high frames", () => {
    expect(braceLayout2x4(4, 4)).toMatchObject({ style: "crossing", length: 30 });
    const { angle } = braceLayout2x4(4, 4);
    expect(angle).toBeGreaterThanOrEqual(20);
    expect(angle).toBeLessThanOrEqual(40);
    expect(braceLayout2x4(4, 2)).toMatchObject({ style: "crossing", length: 30 });
    expect(braceLayout2x4(4, 2).segments).toHaveLength(4);
    // Two bays: both ends would cross the middle upright — opposite corners only
    expect(braceLayout2x4(2, 2).segments).toHaveLength(2);
    expect(braceLayout2x4(3, 1)).toMatchObject({ style: "diagonal", length: 30 });
    expect(braceLayout2x4(3, 1).segments).toHaveLength(2);
    expect(braceLayout2x4(1, 1).segments).toHaveLength(2);
    const config = { hasWheels: false, hasTop: true, rails: "2x4" as const };
    const brace = getStepsForConfig(config).find((s) => s.id === "install-back-supports")!;
    expect(resolveTokens(brace.instruction, 3, 1, config)).toContain("across the next upright at mid-height, up to the top plate");
    expect(resolveTokens(brace.instruction, 3, 1, config)).toContain("1 into the bottom plate, 2 into the upright it crosses and 1 into the top plate");
    expect(computeMaterials(brace, 3, 1, config)).toEqual([
      { name: "2×4 Back Braces", qty: "2", detail: 'Ripped 2×4, 30" (no cut)' },
      { name: '#9 × 3" Screws', qty: "8", detail: "4 per brace" },
    ]);
  });

  it("keeps every brace on the frame, clear of the others, with every screw on wood", () => {
    // Square-cut brace as a polygon
    const rect = (g: { x1: number; y1: number; x2: number; y2: number }, hw: number) => {
      const L = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
      const nx = (-(g.y2 - g.y1) / L) * hw;
      const ny = ((g.x2 - g.x1) / L) * hw;
      return [
        [g.x1 + nx, g.y1 + ny],
        [g.x2 + nx, g.y2 + ny],
        [g.x2 - nx, g.y2 - ny],
        [g.x1 - nx, g.y1 - ny],
      ];
    };
    // Separating-axis test for two convex quads
    const overlap = (a: number[][], b: number[][]) => {
      for (const poly of [a, b])
        for (let i = 0; i < 4; i++) {
          const [x1, y1] = poly[i];
          const [x2, y2] = poly[(i + 1) % 4];
          const ax = -(y2 - y1);
          const ay = x2 - x1;
          const pa = a.map(([x, y]) => x * ax + y * ay);
          const pb = b.map(([x, y]) => x * ax + y * ay);
          if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
        }
      return true;
    };
    const kinds: {
      name: string;
      mini: boolean;
      sideways: boolean;
      tote?: string;
      pitch: number;
      hw: number;
      d: (r: number) => number;
      layout?: (cols: number, rows: number) => ReturnType<typeof braceLayout2x4>;
    }[] = [
      { name: "installer HDX", mini: false, sideways: false, pitch: 21.25, hw: 1.875 / 2, d: (r) => r * 16 + 1.5, layout: (c, r) => installerBraceLayout(c, r, 19.75) },
      { name: "installer GM", mini: false, sideways: false, pitch: 22.25, hw: 1.875 / 2, d: (r) => r * 16 + 1.5, layout: (c, r) => installerBraceLayout(c, r, 20.75) },
      { name: "2×4", mini: false, sideways: false, pitch: 22.5, hw: 1.5625 / 2, d: (r) => upright2x4(r) + 1.5 },
      { name: "2×4 sideways", mini: false, sideways: true, pitch: 31.75, hw: 1.5625 / 2, d: (r) => upright2x4(r) + 1.5 },
      { name: "2×4 sideways GM", mini: false, sideways: true, tote: "GM", pitch: 33.5, hw: 1.5625 / 2, d: (r) => upright2x4(r) + 1.5 },
      { name: "mini", mini: true, sideways: false, pitch: 9.75, hw: 0.625, d: (r) => 5.75 + (r - 1) * 6.5 + 2.5 + 1.5 },
      { name: "mini sideways", mini: true, sideways: true, pitch: 14.5, hw: 0.625, d: (r) => 5.75 + (r - 1) * 6.5 + 2.5 + 1.5 },
    ];
    for (const k of kinds)
      for (let cols = 1; cols <= 8; cols++)
        for (let rows = 1; rows <= 6; rows++) {
          const at = `${k.name} ${cols}×${rows}`;
          const layout = k.layout ? k.layout(cols, rows) : braceLayout2x4(cols, rows, k.sideways, k.mini, k.tote);
          const d = k.d(rows);
          const w = cols * k.pitch;
          expect(layout.segments.length, at).toBeGreaterThanOrEqual(cols > 2 ? 2 : 1);
          const polys = layout.segments.map((g) => rect(g, k.hw));
          for (const [i, g] of layout.segments.entries()) {
            expect(Math.hypot(g.x2 - g.x1, g.y2 - g.y1), at).toBeCloseTo(layout.length, 6);
            for (const [x, y] of polys[i]) {
              expect(x, at).toBeGreaterThanOrEqual(-0.75 - 1e-6);
              expect(x, at).toBeLessThanOrEqual(w + 0.75 + 1e-6);
              expect(y, at).toBeGreaterThanOrEqual(-0.75 - 1e-6);
              expect(y, at).toBeLessThanOrEqual(d + 0.75 + 1e-6);
            }
            expect(g.screws, at).toHaveLength(4);
            for (const p of g.screws) {
              // On a plate or an upright, at least 0.3" in from its edges
              const onPlate = Math.max(0.75 - Math.abs(p.y), 0.75 - Math.abs(p.y - d));
              const upright = Math.round(p.x / k.pitch);
              const onUpright =
                upright >= 0 && upright <= cols && p.y > 0.75 && p.y < d - 0.75
                  ? Math.min(0.75 - Math.abs(p.x - upright * k.pitch), p.y - 0.75, d - 0.75 - p.y)
                  : -1;
              expect(Math.max(onPlate, onUpright), `${at} screw ${p.x.toFixed(2)},${p.y.toFixed(2)}`).toBeGreaterThanOrEqual(0.3 - 1e-6);
            }
          }
          for (let i = 0; i < polys.length; i++)
            for (let j = i + 1; j < polys.length; j++) expect(overlap(polys[i], polys[j]), `${at} braces ${i}/${j}`).toBe(false);
        }
  });

  it("matches the build engine's 2×4-rail heights", () => {
    // Rail tops 13" (14-1/2" from the floor) then 16" apart; 1–5 high = top rail + 2-1/2"; 6 high = a full 8' board
    expect([1, 2, 3, 4, 5, 6].map(upright2x4)).toEqual([15.5, 31.5, 47.5, 63.5, 79.5, 96]);
    expect(railTopMarks2x4(6)).toEqual([13, 29, 45, 61, 77, 93]);
  });

  it("leaves at least 2-1/2 inches from the top rail to the top plate at every height", () => {
    for (let rows = 1; rows <= 6; rows++) {
      const marks = railTopMarks2x4(rows);
      expect(upright2x4(rows) - marks[marks.length - 1], `${rows} high`).toBeGreaterThanOrEqual(2.5);
    }
  });

  it("pairs uprights whose rows add up to 6 on one 8' board, kerf included", () => {
    for (const [a, b] of [[1, 5], [2, 4], [3, 3]]) {
      expect(upright2x4(a) + upright2x4(b) + 0.125).toBeLessThanOrEqual(96);
    }
  });
});
