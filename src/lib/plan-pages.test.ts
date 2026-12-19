import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getPlanPage } from "./plan-pages";

// What the buyer pays for (dimensions, marks, how each step is done) stays
// off the public plan page: steps go by name only, and the gallery shows
// assembly renders without marks.
describe("public plan pages keep the plan behind the paywall", () => {
  const { page } = getPlanPage("adirondack-chair")!;

  it("lists the steps by name only, with no measurements", () => {
    expect(page.steps.length).toBeGreaterThan(0);
    for (const s of page.steps) {
      expect(Object.keys(s)).toEqual(["title"]);
      expect(s.title, s.title).not.toMatch(/\d+(-\d+\/\d+)?"|\d+\/\d+"|\d+°/);
    }
  });

  it("shows only the promo renders, and they exist", () => {
    expect(page.previews.length).toBeGreaterThanOrEqual(2);
    for (const p of page.previews) {
      expect(path.basename(p.image)).toMatch(/^preview-/);
      expect(existsSync(path.join(process.cwd(), "public", p.image)), p.image).toBe(true);
      expect(p.caption).not.toMatch(/\d+(-\d+\/\d+)?"/);
    }
  });

  it("serves no step-by-step renders from the 3D guide", () => {
    for (let i = 1; i <= 11; i++) {
      const f = path.join(process.cwd(), "public/images/chair-plans/3d", `step-${String(i).padStart(2, "0")}.jpg`);
      expect(existsSync(f), f).toBe(false);
    }
  });
});
