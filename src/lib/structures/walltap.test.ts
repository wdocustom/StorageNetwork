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

describe("tapping the finished 3D view", () => {
  it("picks the door, a window, the run, or else the wall", async () => {
    const { itemAt } = await import("@/lib/structures/render/plan");
    const { addRun } = await import("@/lib/structures/designer/edits");
    const s = shed();
    const ft = 10; // a floor top
    const door = s.openings.find((o) => o.id === "door")!;
    // Front wall: s = x + W
    expect(itemAt(s, ft, door.offset - s.width / 2, ft + 40, s.depth / 2)).toEqual({ kind: "opening", id: "door" });
    // Beside the door on the same wall: the wall
    expect(itemAt(s, ft, s.width / 2 - 4, ft + 40, s.depth / 2)).toEqual({ kind: "wall", wall: "front" });
    // Right wall: s = D - z
    const win = s.openings.find((o) => o.wall === "right")!;
    expect(itemAt(s, ft, s.width / 2, ft + win.sill + win.height / 2, s.depth / 2 - win.offset)).toEqual({ kind: "opening", id: win.id });
    // Outside the walls on a coop with a run: the run
    const coop = addRun(PRESETS["coop-4x8"]);
    expect(itemAt(coop, ft, -coop.width / 2 - 30, 20, 0)).toEqual({ kind: "run" });
  });
});
