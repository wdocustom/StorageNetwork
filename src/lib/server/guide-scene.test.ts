import { describe, expect, it } from "vitest";
import { buildGuideScene, frameGeometry } from "./guide-scene";

const CONFIGS = [
  { cols: 4, rows: 4, toteType: "HDX" as const, hasWheels: true, hasTop: true },
  { cols: 1, rows: 1, toteType: "GM" as const, hasWheels: false, hasTop: false },
  { cols: 3, rows: 6, toteType: "HDX" as const, hasWheels: true, hasTop: false, sideways: true },
  { cols: 2, rows: 3, toteType: "MINI" as const, hasWheels: true, hasTop: true },
];

describe("buildGuideScene", () => {
  it.each(CONFIGS)("resolves every step's text ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    expect(scene.steps.length).toBeGreaterThan(4);
    for (const step of scene.steps) {
      // No unresolved TOKENS_LIKE_THIS left for the browser to fill in
      const text = [step.title, step.instruction, step.proTip ?? "", ...step.materials.map((m) => m.qty)].join(" ");
      expect(text).not.toMatch(/\b[A-Z]{2,}_[A-Z_]+\b/);
      expect(step.partStates.posts).toBeDefined();
    }
  });

  it.each(CONFIGS)("only includes parts the build has ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const rolls = c.hasWheels && c.toteType !== "MINI";
    expect(scene.parts.filter((p) => p.kind === "caster")).toHaveLength(rolls ? 4 : 0);
    expect(scene.parts.filter((p) => p.kind === "plytop")).toHaveLength(c.hasTop ? 1 : 0);
    expect(scene.parts.filter((p) => p.group === "posts")).toHaveLength((c.cols + 1) * 2);
    expect(scene.lift).toBe(rolls ? 5.9 : 0);
  });

  it.each(CONFIGS)("drives every rail screw into the upright behind its rail ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const g = frameGeometry(c.cols, c.rows, c.toteType, "2x4", c.sideways);
    const rails = scene.screwSets.find((s) => s.group === "screws")!;
    // 2 per rail end, 2 ends per rail, rails on both faces of middle uprights
    expect(rails.screws).toHaveLength(g.railCenters.length * c.cols * 2 * 2 * 2);
    const headR = 0.22;
    for (const s of rails.screws) {
      const z = s.pos[2];
      const front = z < g.depth / 2;
      const [lo, hi] = front ? [0, g.postD] : [g.depth - g.postD, g.depth];
      // The whole head sits over the upright, not the open bay beside it
      expect(z - headR).toBeGreaterThan(lo);
      expect(z + headR).toBeLessThan(hi);
    }
    // Each rail end's pair is staggered diagonally: different heights and depths
    for (let i = 0; i < rails.screws.length; i += 2) {
      const [a, b] = [rails.screws[i], rails.screws[i + 1]];
      expect(a.pos[0]).toBe(b.pos[0]);
      expect(a.pos[1]).not.toBe(b.pos[1]);
      expect(a.pos[2]).not.toBe(b.pos[2]);
    }
  });

  it("keeps the scene compact enough to send with the plan", () => {
    const scene = buildGuideScene({ cols: 4, rows: 6, toteType: "HDX", hasWheels: true, hasTop: true });
    expect(JSON.stringify(scene).length).toBeLessThan(150_000);
  });
});
