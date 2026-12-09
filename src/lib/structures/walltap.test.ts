import { describe, expect, it } from "vitest";
import { setWallFinish } from "@/lib/structures/designer/edits";
import { nearestWall, wallAt } from "@/lib/structures/render/plan";
import { PRESETS } from "@/lib/structures/presets";
import type { StructureSpec } from "@/lib/structures/spec";

const shed = () => structuredClone(PRESETS["shed-10x12"]) as StructureSpec;

describe("a wall's own finish", () => {
  it("sets one wall's siding and color, and drops it when it matches the rest", () => {
    let s = setWallFinish(shed(), "left", { color: "sage" });
    expect(s.finishes.perWall).toEqual({ left: { color: "sage" } });
    s = setWallFinish(s, "left", { siding: "board-batten" });
    expect(s.finishes.perWall?.left).toEqual({ color: "sage", siding: "board-batten" });
    // Back to the building's own: no accent left
    s = setWallFinish(s, "left", { siding: s.walls.siding, color: s.finishes.sidingColor });
    expect(s.finishes.perWall).toBeUndefined();
  });

  it("leaves the other walls alone", () => {
    let s = setWallFinish(shed(), "front", { color: "sage" });
    s = setWallFinish(s, "back", { color: "cedar" });
    s = setWallFinish(s, "front", { color: undefined });
    expect(s.finishes.perWall).toEqual({ back: { color: "cedar" } });
  });
});

describe("tapping a wall in the plan", () => {
  it("finds the wall nearest the tap, measured from its outside face", () => {
    const s = shed();
    // Plan coordinates: x across the width, y down the depth, front wall at +depth/2
    expect(nearestWall(s, [0, s.depth / 2 - 1]).wall).toBe("front");
    expect(nearestWall(s, [0, -s.depth / 2 + 1]).wall).toBe("back");
    expect(nearestWall(s, [-s.width / 2 + 1, 0]).wall).toBe("left");
    expect(nearestWall(s, [s.width / 2 + 2, 0]).wall).toBe("right");
    expect(nearestWall(s, [s.width / 2 + 2, 0]).distance).toBeCloseTo(2, 6);
  });
});

describe("tapping a wall in 3D", () => {
  it("picks the wall whose face the tap lands on, corners going to the nearer face", () => {
    const s = shed();
    const W = s.width / 2;
    const D = s.depth / 2;
    expect(wallAt(s, 0, D + 0.3)).toBe("front");
    expect(wallAt(s, 10, -D - 0.3)).toBe("back");
    expect(wallAt(s, -W - 0.3, 5)).toBe("left");
    expect(wallAt(s, W + 0.3, -20)).toBe("right");
    expect(wallAt(s, W - 1, D + 0.2)).toBe("front");
  });
});
