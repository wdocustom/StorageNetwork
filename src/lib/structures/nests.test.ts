import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { NEST_BANK_ID, nestCenter, nestsMovable } from "@/lib/structures/framing/coop";
import { nestRange, offsetRange, placeNests, setCoop, setSize } from "@/lib/structures/designer/edits";
import { PRESETS } from "@/lib/structures/presets";
import { validateStructure } from "@/lib/structures/validate";
import { membersBounds } from "@/lib/structures/members";
import type { StructureSpec } from "@/lib/structures/spec";

const errors = (s: StructureSpec) => validateStructure(s).errors.map((e) => e.code);
const bank = (s: StructureSpec) => frameStructure(s).walls.find((w) => w.id === s.coop!.nests.side)!.openings.find((o) => o.id === NEST_BANK_ID);
const nestMembers = (s: StructureSpec) => frameStructure(s).members.filter((m) => m.role.startsWith("nest"));

describe("nests on small coops stay centered", () => {
  for (const id of ["coop-4x8", "coop-4x6-portable"] as const) {
    it(`${id}: an offset is ignored, the range is the middle`, () => {
      const s = PRESETS[id];
      expect(nestsMovable(s)).toBe(false);
      const length = s.coop!.nests.side === "front" || s.coop!.nests.side === "back" ? s.width : s.depth;
      expect(nestRange(s)).toEqual([length / 2, length / 2]);
      const moved = placeNests(s, { offset: 10 });
      expect(moved.coop!.nests.offset).toBeUndefined();
      expect(nestCenter(moved)).toBe(length / 2);
    });
  }
});

describe("nests on 8 ft coops and up can be placed", () => {
  const s = PRESETS["coop-10x12"]; // nests outside on the 144" left wall

  it("move along the wall, framing and fittings with them", () => {
    expect(nestsMovable(s)).toBe(true);
    const before = nestMembers(s);
    const moved = placeNests(s, { offset: 100 });
    expect(moved.coop!.nests.offset).toBe(100);
    const ro = bank(moved)!.ro;
    expect((ro.s0 + ro.s1) / 2).toBeCloseTo(100, 1);
    const after = nestMembers(moved);
    expect(after.length).toBe(before.length);
    // The left wall runs along z: the bank's members moved 28" along it
    const z = (ms: typeof before) => {
      const b = membersBounds(ms)!;
      return (b.min[2] + b.max[2]) / 2;
    };
    expect(Math.abs(z(after) - z(before))).toBeCloseTo(28, 0);
    expect(errors(moved).filter((c) => !errors(s).includes(c))).toEqual([]);
  });

  it("the range's ends frame; past them is pulled back", () => {
    const [lo, hi] = nestRange(s);
    expect(lo).toBeLessThan(72);
    expect(hi).toBeGreaterThan(72);
    // Clear of the vent on the left wall (at 20") so only the bank is checked
    const noVent: StructureSpec = { ...s, openings: s.openings.filter((o) => o.wall !== "left") };
    for (const offset of [lo, hi]) {
      const placed = placeNests(noVent, { offset });
      expect(bank(placed)).toBeDefined();
      expect(validateStructure(placed).errors.filter((e) => e.code === "opening-outside")).toEqual([]);
    }
    const far = placeNests(noVent, { offset: 999 }).coop!.nests.offset!;
    const near = placeNests(noVent, { offset: 0 }).coop!.nests.offset!;
    // On the 1/2" grid, inside the range
    expect(far).toBeLessThanOrEqual(hi);
    expect(hi - far).toBeLessThan(0.5);
    expect(near).toBeGreaterThanOrEqual(lo);
    expect(near - lo).toBeLessThan(0.5);
    expect((far * 2) % 1).toBe(0);
  });

  it("a box inside can't stand in front of a door", () => {
    // Two nests inside, on the 10×12's front wall: its people door is centered at 60
    const inside = setCoop(s, { nests: { count: 2, access: "interior", side: "front" } });
    const atDoor = placeNests(inside, { offset: 60 });
    expect(validateStructure(atDoor).errors.some((e) => e.code === "coop-fit" && e.message.includes("in front of"))).toBe(true);
    const [lo] = nestRange(atDoor);
    const clear = placeNests(atDoor, { offset: lo });
    expect(validateStructure(clear).errors.some((e) => e.message.includes("in front of \"door\""))).toBe(false);
  });

  it("go back to centered when they change wall or the coop shrinks under 8 ft", () => {
    const placed = placeNests(s, { offset: 100 });
    expect(placeNests(placed, { side: "back" }).coop!.nests.offset).toBeUndefined();
    expect(setCoop(placed, { nests: { ...placed.coop!.nests, side: "right" } }).coop!.nests.offset).toBeUndefined();
    expect(setSize(placed, { width: 72 }).coop!.nests.offset).toBeUndefined();
    // Fewer nests: still placed, kept in range
    expect(setCoop(placed, { nests: { ...placed.coop!.nests, count: 2 } }).coop!.nests.offset).toBe(100);
  });

  it("an opening's range on the nests' wall isn't cut short by the bank", () => {
    const vent = s.openings.find((o) => o.id === "vent-left")!;
    const [lo, hi] = offsetRange(s, vent);
    expect(hi - lo).toBeGreaterThan(100);
  });
});

describe("more nests than fit beside a vent", () => {
  it("slide along the wall clear of it, and stay put when nothing on the wall is in the way", () => {
    const s = structuredClone(PRESETS["coop-8x8"]) as StructureSpec;
    const four = setCoop(s, { nests: { ...s.coop!.nests, count: 4 } });
    const overlap = (x: StructureSpec) => validateStructure(x).errors.filter((e) => e.code === "opening-overlap");
    expect(overlap(four)).toEqual([]);
    expect(nestCenter(four)).not.toBe(nestCenter(s));
    // Two nests already clear: not moved
    const two = setCoop(s, { nests: { ...s.coop!.nests, count: 2 } });
    expect(two.coop!.nests.offset).toBe(s.coop!.nests.offset);
  });

  it("are named plainly when they still don't fit", () => {
    const s = structuredClone(PRESETS["coop-8x8"]) as StructureSpec;
    const six = setCoop(s, { nests: { ...s.coop!.nests, count: 6 } });
    const msg = validateStructure(six).errors.find((e) => e.code === "opening-overlap")!.message;
    expect(msg).toBe("The nest bank overlaps the vent on the left wall (king stud to king stud).");
  });
});

describe("openings by name", () => {
  it("say which one when a wall has more than one of a kind, never the id", async () => {
    const { openingName } = await import("@/lib/structures/opening-name");
    const s = structuredClone(PRESETS["coop-10x12"]) as StructureSpec;
    expect(openingName(s.openings, "vent-back-1", true)).toBe("The first vent on the back wall");
    expect(openingName(s.openings, "vent-back-2")).toBe("the second vent on the back wall");
    expect(openingName(s.openings, "vent-front")).toBe("the vent on the front wall");
    expect(openingName(s.openings, "nope")).toBe("that opening");
  });
});
