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

describe("what a tap's ray goes through", () => {
  it("picks a coop's doors, nest box and ramp, and openings seen through the run", async () => {
    const { pickFromHits } = await import("@/lib/structures/render/plan");
    const { addRun } = await import("@/lib/structures/designer/edits");
    const coop = addRun(structuredClone(PRESETS["coop-4x8"]) as StructureSpec);
    const ft = 30;
    const W = coop.width / 2;
    const D = coop.depth / 2;
    const cleanout = coop.openings.find((o) => o.id === "cleanout")!;
    // Right wall: s = D - z. The door leaf is framing; the siding behind it has a hole
    const onCleanout: [number, number, number] = [W + 0.5, ft + cleanout.sill + cleanout.height / 2, D - cleanout.offset];
    expect(pickFromHits(coop, ft, [{ kind: "member", id: "coop/coop-door/02", point: onCleanout }])).toEqual({ kind: "opening", id: "cleanout" });
    // Legs are seen past
    expect(pickFromHits(coop, ft, [{ kind: "member", id: "foundation/leg/01", point: [0, 0, 0] }, { kind: "member", id: "coop/coop-door/02", point: onCleanout }])).toEqual({ kind: "opening", id: "cleanout" });
    // Through the run's cloth: the pop door behind it wins, the bare wall doesn't
    const pop = coop.openings.find((o) => o.type === "pop-door")!;
    expect(pop.wall).toBe("left");
    const onPop: [number, number, number] = [-W - 0.5, ft + pop.sill + pop.height / 2, pop.offset - D];
    expect(pickFromHits(coop, ft, [{ kind: "run" }, { kind: "member", id: "coop/coop-door/01", point: onPop }])).toEqual({ kind: "opening", id: pop.id });
    expect(pickFromHits(coop, ft, [{ kind: "run" }, { kind: "skin", material: "siding", point: [-W - 0.3, ft + 50, D - 2] }])).toEqual({ kind: "run" });
    // A vent's cloth, a finger's width off its edge, still picks the vent on a touch screen
    const vent = coop.openings.find((o) => o.id === "vent-right")!;
    const besideVent: [number, number, number] = [W + 0.3, ft + vent.sill + vent.height / 2, D - (vent.offset + vent.width / 2 + 6)];
    expect(pickFromHits(coop, ft, [{ kind: "skin", material: "siding", point: besideVent }])).toEqual({ kind: "wall", wall: "right" });
    expect(pickFromHits(coop, ft, [{ kind: "skin", material: "siding", point: besideVent }], 8)).toEqual({ kind: "opening", id: "vent-right" });
    // The nest box is the nests; the pop door's ramp is its pop door; the roof is the roof
    expect(pickFromHits(coop, ft, [{ kind: "member", id: "coop/nest-lid/01", point: [0, 0, D + 10] }])).toEqual({ kind: "nests" });
    expect(pickFromHits(coop, ft, [{ kind: "member", id: "coop/pop-ramp/01", point: [-W - 20, 10, 0] }])).toEqual({ kind: "opening", id: pop.id });
    expect(pickFromHits(coop, ft, [{ kind: "skin", material: "roof", point: [0, 90, 0] }, { kind: "skin", material: "siding", point: onCleanout }])).toEqual({ kind: "roof" });
    expect(pickFromHits(coop, ft, [{ kind: "member", id: "roof/fly-rafter/01", point: [0, 90, 0] }])).toEqual({ kind: "roof" });
    // The floor's edge stops a tap without picking anything
    expect(pickFromHits(coop, ft, [{ kind: "skin", material: "subfloor", point: [0, ft, 0] }])).toBeNull();
  });
});
