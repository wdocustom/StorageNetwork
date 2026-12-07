import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { boxMember, memberVertices, overlappingMembers, planarMember, toScene, type Member } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import type { Vec3 } from "@/lib/structures/geometry";

const info = (id: string) => ({ id, stock: "2x4", role: "stud" as const, assembly: "floor" as const, label: id });

const sorted = (pts: Vec3[]) =>
  pts.map((p) => p.map((v) => Math.round(v * 1e4) / 1e4 + 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

describe("boxMember", () => {
  it("fills the box it was given, length and width along the axes asked for", () => {
    const m = boxMember(info("a"), [0, 0, 0], [92.625, 1.5, 3.5], "x", "z");
    expect([m.length, m.width, m.thickness]).toEqual([92.625, 3.5, 1.5]);
    expect(m.position).toEqual([46.3125, 0.75, 1.75]);
    const stud = boxMember(info("b"), [0, 0, 0], [1.5, 92.625, 3.5], "y", "z");
    expect([stud.length, stud.width, stud.thickness]).toEqual([92.625, 3.5, 1.5]);
    expect(sorted(memberVertices(stud))).toEqual(
      sorted([0, 1.5].flatMap((x) => [0, 92.625].flatMap((y) => [0, 3.5].map((z) => [x, y, z] as Vec3)))),
    );
    expect(stud.profile).toBeUndefined();
  });
});

describe("planarMember", () => {
  const triangle: [number, number][] = [
    [0, 0],
    [10, 0],
    [0, 5],
  ];

  it("keeps an outline in the length × width face, extruded through the thickness", () => {
    const m = planarMember(info("t"), { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }, [triangle], [0, 1.5]);
    expect([m.length, m.width, m.thickness]).toEqual([10, 5, 1.5]);
    expect(m.profilePlane).toBeUndefined();
    expect(sorted(memberVertices(m))).toEqual(sorted(triangle.flatMap(([x, y]) => [[x, y, 0], [x, y, 1.5]] as Vec3[])));
  });

  it("keeps an outline in the length × thickness face, extruded through the width", () => {
    const m = planarMember(info("t"), { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }, [triangle], [0, 3.5], [0, 1], "thickness");
    expect([m.length, m.width, m.thickness]).toEqual([5, 3.5, 10]);
    expect(m.profilePlane).toBe("xy");
    expect(sorted(memberVertices(m))).toEqual(sorted(triangle.flatMap(([x, y]) => [[x, y, 0], [x, y, 3.5]] as Vec3[])));
  });

  it("measures length along a sloped direction", () => {
    // A 2×6 laid at 6/12 in the X–Y plane: 20" along the slope
    const c = Math.cos(Math.atan(0.5));
    const s = Math.sin(Math.atan(0.5));
    const along: [number, number] = [c, -s];
    const across: [number, number] = [s, c];
    const corner = (a: number, b: number): [number, number] => [a * along[0] + b * across[0], a * along[1] + b * across[1]];
    const m = planarMember(info("r"), { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }, [[corner(0, 0), corner(20, 0), corner(20, 5.5), corner(0, 5.5)]], [0, 1.5], along);
    expect(m.length).toBeCloseTo(20, 9);
    expect(m.width).toBeCloseTo(5.5, 9);
    expect(m.profile).toBeUndefined();
  });
});

describe("overlappingMembers", () => {
  const a = boxMember(info("a"), [0, 0, 0], [10, 1.5, 3.5], "x", "z");

  it("lets members touch", () => {
    const b = boxMember(info("b"), [10, 0, 0], [20, 1.5, 3.5], "x", "z");
    const onTop = boxMember(info("c"), [0, 1.5, 0], [10, 3, 3.5], "x", "z");
    expect(overlappingMembers([a, b, onTop])).toEqual([]);
  });

  it("finds members that share space", () => {
    const b = boxMember(info("b"), [9, 0, 0], [20, 1.5, 3.5], "x", "z");
    expect(overlappingMembers([a, b])).toEqual([["a", "b"]]);
  });

  it("uses the real outline, not the bounding box", () => {
    // A triangle whose box covers a block that the triangle itself misses
    const tri = planarMember(info("t"), { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }, [[[0, 0], [10, 0], [0, 10]]], [0, 1.5]);
    const block = boxMember(info("k"), [8, 8, 0], [10, 10, 1.5], "x", "y");
    expect(overlappingMembers([tri, block])).toEqual([]);
    const inside = boxMember(info("k2"), [1, 1, 0], [3, 3, 1.5], "x", "y");
    expect(overlappingMembers([tri, inside])).toEqual([["t", "k2"]]);
  });

  it("would catch a rafter without its birdsmouth sitting in the wall plate", () => {
    const frame = frameStructure(PRESETS["shed-8x10"]).members;
    const rafter = frame.find((m) => m.id === "roof/rafter/02R") as Member;
    const dropped = { ...rafter, position: [rafter.position[0], rafter.position[1] - 1, rafter.position[2]] as Vec3 };
    const pairs = overlappingMembers(frame.map((m) => (m.id === rafter.id ? dropped : m)));
    expect(pairs.some(([p, q]) => p === rafter.id || q === rafter.id)).toBe(true);
  });
});

describe("toScene", () => {
  it("emits one piece per member, grouped by assembly, with profiles kept", () => {
    const f = frameStructure(PRESETS["shed-8x10"]);
    const scene = toScene(f.members, "8×10");
    expect(scene.pieces).toHaveLength(f.members.length);
    expect(scene.groups.map((g) => g.id)).toEqual(["foundation", "floor", "wall:front", "wall:back", "wall:left", "wall:right", "roof"]);
    const rafter = scene.pieces.find((p) => p.role === "rafter");
    expect(rafter?.profile?.length).toBe(3);
    const gable = scene.pieces.find((p) => p.role === "gable-stud");
    expect(gable?.profilePlane).toBe("xy");
  });
});
