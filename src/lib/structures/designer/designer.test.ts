import { describe, expect, it } from "vitest";
import {
  OPENING_EDGE,
  addOpening,
  applyPreset,
  bestOffset,
  edit,
  offsetRange,
  removeOpening,
  setSize,
  updateOpening,
} from "@/lib/structures/designer/edits";
import { commit, redo, startHistory, undo, HISTORY_LIMIT } from "@/lib/structures/designer/history";
import { decodeSpec, encodeSpec, hashFor, specFromHash } from "@/lib/structures/designer/storage";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const shed10x12 = (): StructureSpec => structuredClone(PRESETS["shed-10x12"]);

describe("edit", () => {
  it("returns a new spec and leaves the old one alone", () => {
    const a = shed10x12();
    const b = edit(a, (d) => {
      d.roof.pitch = 8;
    });
    expect(b.roof.pitch).toBe(8);
    expect(a.roof.pitch).toBe(6);
  });

  it("refuses a change the schema refuses", () => {
    const a = shed10x12();
    const b = edit(a, (d) => {
      d.roof.pitch = 40; // schema max 18
    });
    expect(b).toBe(a);
  });
});

describe("presets and size", () => {
  it("a preset keeps the buyer's site and finishes", () => {
    const mine = edit(DEFAULT_SPEC, (d) => {
      d.site.groundSnowLoadPsf = 50;
      d.finishes.sidingColor = "sage";
    });
    const next = applyPreset(mine, "shed-12x16");
    expect(next.width).toBe(144);
    expect(next.depth).toBe(192);
    expect(next.openings).toHaveLength(3);
    expect(next.site.groundSnowLoadPsf).toBe(50);
    expect(next.finishes.sidingColor).toBe("sage");
  });

  it("clamps the size to the designer's limits", () => {
    const s = setSize(shed10x12(), { width: 12, depth: 9999 });
    expect(s.width).toBe(48);
    expect(s.depth).toBe(480);
  });

  it("clamps a typed wall height instead of ignoring it", () => {
    // Typing 0 used to fail the spec check, so the edit was dropped and the box snapped back
    expect(setSize(shed10x12(), { wallHeight: 0 }).wallHeight).toBe(48);
    expect(setSize(shed10x12(), { wallHeight: 500 }).wallHeight).toBe(144);
    expect(setSize(shed10x12(), { wallHeight: 100 }).wallHeight).toBe(100);
  });

  it("keeps openings on a wall that shrinks", () => {
    // The right wall's window sits at 72" on a 144" wall
    const s = setSize(shed10x12(), { depth: 96 });
    const w = s.openings.find((o) => o.id === "window-right")!;
    // 24" window: rough opening 24.5" wide, so its center stays within 12.25 + edge of each end
    expect(w.offset).toBeLessThanOrEqual(96 - 12.25 - OPENING_EDGE + 1e-9);
    expect(w.offset).toBe(72);
    const t = setSize(shed10x12(), { depth: 60 });
    expect(t.openings.find((o) => o.id === "window-right")!.offset).toBeCloseTo(60 - 12.25 - OPENING_EDGE, 9);
  });
});

describe("openings", () => {
  it("offset range: the opening's own framing stays clear of the corners", () => {
    const s = shed10x12();
    const door = s.openings.find((o) => o.id === "door")!;
    // 5/0 French outswing: frame 62 → rough 63; half 31.5. Its 63" span
    // takes two king studs a side (R602.7.5) and one jack: 4.5" past the
    // rough opening. The corner framing leaves the wall clear from 5 to
    // 115 (3.5" wall + an end stud). So 5 + 4.5 + 31.5 = 41 to 79, not
    // the rough estimate's 39.5 to 80.5, which the framing turned down.
    expect(offsetRange(s, door)).toEqual([41, 79]);
    for (const offset of [41, 79]) {
      const moved = updateOpening(s, "door", { offset });
      expect(validateStructure(moved).errors.filter((e) => e.ref === "door")).toEqual([]);
    }
    expect(validateStructure({ ...s, openings: s.openings.map((o) => (o.id === "door" ? { ...o, offset: 80.5 } : o)) }).errors.map((e) => e.code)).toContain("opening-outside");
  });

  it("adds a door in the middle of an empty wall with a fresh id", () => {
    const { spec, id } = addOpening(shed10x12(), "door-prehung", "back");
    expect(id).toBe("door-2");
    const o = spec.openings.find((x) => x.id === id)!;
    expect(o).toMatchObject({ wall: "back", offset: 60, width: 35.75, height: 79.25, sill: 0, swing: "out" });
  });

  it("puts a second window where it has the most room", () => {
    // Right wall, 144": a window already at 72. The range is 12.25 + 8 =
    // 20.25 to 123.75; on the 1/2" grid the ends are 20.5 and 123.5, both
    // 27" clear of the first window: the tie goes to the first found.
    const { spec, id } = addOpening(shed10x12(), "window", "right");
    const o = spec.openings.find((x) => x.id === id)!;
    expect(offsetRange(spec, o)).toEqual([20.25, 123.75]);
    expect(o.offset).toBe(20.5);
    expect(bestOffset(spec, o)).toBe(o.offset);
    expect(validateStructure(spec).errors.filter((e) => e.ref === id)).toEqual([]);
  });

  it("moving to another wall finds a spot there; changing type picks a size the type comes in", () => {
    let s = shed10x12();
    s = updateOpening(s, "window-right", { wall: "left" });
    expect(s.openings.find((o) => o.id === "window-right")).toMatchObject({ wall: "left", offset: 72 });
    s = updateOpening(s, "door", { type: "door-prehung" });
    // 60 → nearest single width 41.75
    expect(s.openings.find((o) => o.id === "door")).toMatchObject({ type: "door-prehung", width: 41.75, height: 79.25 });
    s = updateOpening(s, "door", { type: "window" });
    expect(s.openings.find((o) => o.id === "door")).toMatchObject({ type: "window", width: 24, height: 36, sill: 46 });
  });

  it("an offset past the end is pulled back onto the wall", () => {
    const s = updateOpening(shed10x12(), "window-right", { offset: 999 });
    expect(s.openings.find((o) => o.id === "window-right")!.offset).toBeCloseTo(144 - 12.25 - OPENING_EDGE, 9);
  });

  it("removes", () => {
    expect(removeOpening(shed10x12(), "door").openings.map((o) => o.id)).toEqual(["window-right"]);
  });
});

describe("history", () => {
  it("undo and redo walk the stack", () => {
    let h = startHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(2);
    // A new commit drops the redo branch
    h = commit(h, 9);
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });

  it("one gesture is one undo step", () => {
    let h = startHistory(0);
    for (let v = 1; v <= 10; v++) h = commit(h, v, "drag-1");
    expect(h.present).toBe(10);
    expect(h.past).toEqual([0]);
    h = commit(h, 11, "drag-2");
    expect(h.past).toEqual([0, 10]);
    expect(undo(undo(h)).present).toBe(0);
  });

  it("keeps at most HISTORY_LIMIT steps", () => {
    let h = startHistory(0);
    for (let v = 1; v <= HISTORY_LIMIT + 20; v++) h = commit(h, v);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(20);
  });
});

describe("links", () => {
  it("round-trips a spec through a URL-safe string", () => {
    const s = PRESETS["shed-12x16"];
    const text = encodeSpec(s);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSpec(text)).toEqual(s);
    expect(specFromHash(hashFor(s))).toEqual(s);
  });

  it("drops anything that isn't a valid spec", () => {
    expect(decodeSpec("not base64 !")).toBeNull();
    expect(decodeSpec(encodeSpec({ ...PRESETS["shed-8x10"], width: 5 } as StructureSpec))).toBeNull();
    expect(decodeSpec(btoa("{}"))).toBeNull();
    expect(specFromHash("#x=1")).toBeNull();
    expect(decodeSpec("A".repeat(40_000))).toBeNull();
  });
});
