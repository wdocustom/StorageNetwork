import { describe, expect, it } from "vitest";
import { buildGuideScene, frameGeometry } from "./guide-scene";

const CONFIGS = [
  { cols: 4, rows: 4, toteType: "HDX" as const, hasWheels: true, hasTop: true },
  { cols: 1, rows: 1, toteType: "GM" as const, hasWheels: false, hasTop: false },
  { cols: 3, rows: 6, toteType: "HDX" as const, hasWheels: true, hasTop: false, sideways: true },
  { cols: 2, rows: 3, toteType: "MINI" as const, hasWheels: true, hasTop: true },
  // Installer plywood-rail frame
  { cols: 3, rows: 4, toteType: "GM" as const, hasWheels: false, hasTop: true, rails: "plywood" as const },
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

  it.each(CONFIGS)("drives brace screws down into the frame, heads on the brace face ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const braces = scene.parts.filter((p) => p.group === "backSupports");
    expect(braces.length).toBeGreaterThan(0);
    for (const b of braces) {
      for (const s of b.screws ?? []) {
        // Screw model: head at origin, tip along -Y. After rotating about X by
        // rot[0], the tip points along z = -sin(rot[0]): it must point -Z,
        // into the frame under the brace (the back face is at +Z).
        expect(-Math.sin(s.rot[0])).toBeLessThan(-0.99);
        // Head on the brace's outer face, not buried at its center
        expect(s.pos[2]).toBeCloseTo((b.size![2] / 2) + 0.06, 3);
      }
    }
  });

  it.each(CONFIGS)("lands every brace screw on a plate or an upright ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const braces = scene.parts.filter((p) => p.group === "backSupports");
    // Frame members under the back face: the back uprights and back plates
    const members = scene.parts.filter(
      (p) => p.group !== "backSupports" && !p.rz && p.size && p.pos[2] + p.size[2] / 2 > scene.depth - 0.01 && p.pos[2] < scene.depth,
    );
    for (const b of braces) {
      expect(b.label).toBeTruthy();
      const rz = b.rz ?? 0;
      for (const s of b.screws ?? []) {
        const x = b.pos[0] + s.pos[0] * Math.cos(rz) - s.pos[1] * Math.sin(rz);
        const y = b.pos[1] + s.pos[0] * Math.sin(rz) + s.pos[1] * Math.cos(rz);
        const clear = Math.max(
          ...members.map((m) => Math.min(x - (m.pos[0] - m.size![0] / 2), m.pos[0] + m.size![0] / 2 - x, y - (m.pos[1] - m.size![1] / 2), m.pos[1] + m.size![1] / 2 - y)),
        );
        expect(clear, `screw at ${x.toFixed(2)},${y.toFixed(2)}`).toBeGreaterThanOrEqual(0.29);
      }
    }
  });

  it.each(CONFIGS)("drives the top's screws into the front and back top plates at each upright ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const set = scene.screwSets.findIndex((s) => s.group === "plyTop");
    if (!c.hasTop) {
      expect(set === -1 || scene.screwSets[set].screws.length === 0).toBe(true);
      return;
    }
    const screws = scene.screwSets[set].screws;
    expect(screws).toHaveLength((c.cols + 1) * 2);
    const plates = scene.parts.filter((p) => p.group === "topPlates");
    const posts = scene.parts.filter((p) => p.group === "posts");
    for (const s of screws) {
      // Over a top plate (the only wood under the plywood), at an upright
      const plate = plates.find((p) => Math.abs(s.pos[2] - p.pos[2]) <= p.size![2] / 2 - 0.5);
      expect(plate, `screw at z ${s.pos[2]}`).toBeDefined();
      expect(posts.some((p) => Math.abs(p.pos[0] - s.pos[0]) < 0.01)).toBe(true);
      // Head on the plywood, tip down through it into the plate
      expect(s.pos[1]).toBeCloseTo(plate!.pos[1] + plate!.size![1] / 2 + 0.75, 3);
      expect(s.rot).toEqual([0, 0, 0]);
    }
    const top = scene.steps.find((st) => st.id === "attach-top")!;
    const beat = top.focus!.beats[0];
    expect(beat.screws !== "own" && beat.screws?.set).toBe(set);
    expect(beat.screws !== "own" && beat.screws?.idx).toHaveLength(screws.length);
  });

  it.each(CONFIGS)("gives every joining step a close-up of real pieces and screws ($cols×$rows $toteType)", (c) => {
    const scene = buildGuideScene(c);
    const joining = ["build-ladders", "attach-bottom-plates", "attach-top-plates", "install-back-supports", "attach-casters", "attach-top"];
    for (const step of scene.steps) {
      if (!joining.includes(step.id)) {
        expect(step.focus).toBeUndefined();
        continue;
      }
      const f = step.focus!;
      expect(f, step.id).toBeDefined();
      expect(f.beats.length).toBeGreaterThan(0);
      for (const b of f.beats) {
        const part = scene.parts[b.part];
        // The piece is one this step shows, and reaches into the close-up's box
        expect(step.partStates[part.group], `${step.id} ${part.group}`).toBe("visible");
        for (let k = 0; k < 3; k++) {
          const half = (part.size?.[k] ?? 0) / 2;
          expect(part.pos[k] + half).toBeGreaterThanOrEqual(f.box.min[k] - 1e-6);
          expect(part.pos[k] - half).toBeLessThanOrEqual(f.box.max[k] + 1e-6);
        }
        if (b.screws === "own") expect(part.screws?.length).toBeGreaterThan(0);
        else if (b.screws) {
          const set = scene.screwSets[b.screws.set];
          if (set.when) expect(set.when).toContain(step.id);
          for (const i of b.screws.idx) {
            const s = set.screws[i];
            expect(s).toBeDefined();
            // Each screw is in the close-up too
            for (let k = 0; k < 3; k++) {
              expect(s.pos[k]).toBeGreaterThanOrEqual(f.box.min[k] - 1e-6);
              expect(s.pos[k]).toBeLessThanOrEqual(f.box.max[k] + 1e-6);
            }
          }
        }
      }
    }
    // Rails: the top two of one ladder, 4 screws each
    const ladders = scene.steps.find((s) => s.id === "build-ladders")!.focus!;
    expect(ladders.beats).toHaveLength(Math.min(2, c.rows));
    for (const b of ladders.beats) expect(b.screws !== "own" && b.screws?.idx).toHaveLength(4);
  });

  it("keeps the scene compact enough to send with the plan", () => {
    const scene = buildGuideScene({ cols: 4, rows: 6, toteType: "HDX", hasWheels: true, hasTop: true });
    expect(JSON.stringify(scene).length).toBeLessThan(150_000);
  });
});
