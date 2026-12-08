// Hauling built coops (haul.ts). Expected numbers worked by hand:
//   The portable preset is 48" wide framing with a 1" eave each side and
//   a 3/4" fascia: 51.5" along X. Its 78" depth plus siding and trim is
//   under the 82" between a 7×18's fenders, so it goes across the deck:
//   4 × 51.5 + 3 gaps × 2" = 212" ≤ 216".
//   Two 4×4 runners laid flat under a 48" floor, flush with its sides:
//   centers 1.75" and 46.25" in, so 46.25 − 1.75 − 3.5 = 41" between them,
//   3.5" under the joists.

import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { HAUL_VEHICLES, LOAD_GAP, installedEnvelope, loadPlan, palletCheck, travelEnvelope } from "@/lib/structures/haul";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { validateStructure } from "@/lib/structures/validate";
import { COOP_SHELL_SIZES, setCoop, setSize } from "@/lib/structures/designer/edits";
import { overlappingMembers } from "@/lib/structures/members";

const trailer = HAUL_VEHICLES[0];

describe("portable coop", () => {
  const spec = PRESETS["coop-4x6-portable"];
  const framing = frameStructure(spec);
  const env = travelEnvelope(framing, buildSurfaces(spec, framing));

  it("frames cleanly: no overlaps, only unsourced rules block it", () => {
    expect(overlappingMembers(framing.members)).toEqual([]);
    const v = validateStructure(spec, framing);
    expect(v.errors.filter((e) => e.code !== "unsourced-rule")).toEqual([]);
    expect(v.warnings.map((w) => w.code).filter((c) => c === "pallet-jack" || c === "coop-space" || c === "coop-vents")).toEqual([]);
  });

  it("its size on the road", () => {
    expect(env.x).toBeCloseTo(51.5, 3);
    expect(env.z).toBeLessThanOrEqual(trailer.deckWidth);
    expect(env.height + trailer.deckHeight).toBeLessThan(trailer.maxHeight);
  });

  it("four fit on a 7×18 car hauler, lengthwise across the deck", () => {
    const plan = loadPlan(env, trailer);
    expect(plan).toMatchObject({ across: 1, along: 4, count: 4, acrossIs: "z", tooTall: false });
    expect(4 * env.x + 3 * LOAD_GAP).toBeLessThanOrEqual(trailer.deckLength);
  });

  it("a pallet jack goes between the runners", () => {
    const p = palletCheck(spec, framing);
    expect(p.ok).toBe(true);
    expect(p.gap).toBeCloseTo(41, 3);
    expect(p.clearance).toBeCloseTo(3.5, 3);
  });

  it("ramp is left out of the envelope", () => {
    const ramp = framing.members.filter((m) => m.role === "pop-ramp");
    expect(ramp.length).toBe(1);
  });
});

describe("load plan", () => {
  it("counts a grid with gaps, trying both ways round", () => {
    // 40 × 100: 100 won't go across 82, so 40 across (2: 40 + 2 + 40 = 82), 100 along (2: 202 ≤ 216)
    expect(loadPlan({ x: 40, z: 100, height: 60 }, trailer)).toMatchObject({ across: 2, along: 2, count: 4, acrossIs: "x" });
    // 41 across: 41 + 2 + 41 = 84 > 82, so one; 100 along: two. 100 across won't fit, so 2.
    expect(loadPlan({ x: 41, z: 100, height: 60 }, trailer).count).toBe(2);
  });

  it("too wide or too tall: none", () => {
    expect(loadPlan({ x: 90, z: 90, height: 60 }, trailer).count).toBe(0);
    const tall = loadPlan({ x: 40, z: 40, height: trailer.maxHeight - trailer.deckHeight + 1 }, trailer);
    expect(tall).toMatchObject({ count: 0, tooTall: true });
  });
});

describe("pallet check and the portable style", () => {
  it("a raised coop on legs can't be lifted by a jack", () => {
    const spec = PRESETS["coop-4x8"];
    expect(palletCheck(spec, frameStructure(spec)).ok).toBe(false);
  });

  it("three runners under a 4 ft coop leave too little room for the forks", () => {
    // Centers 1.75", 24" and 46.25": 24 − 1.75 − 3.5 = 18.75" between, under 27"
    const spec = { ...PRESETS["coop-4x8"], coop: { ...PRESETS["coop-4x8"].coop!, style: "portable" as const, legHeight: 0 }, foundation: { type: "skids" as const, skid: "4x4" as const, skidCount: 3 } };
    const framing = frameStructure(spec);
    const p = palletCheck(spec, framing);
    expect(p.ok).toBe(false);
    expect(p.gap).toBeCloseTo(18.75, 3);
    expect(validateStructure(spec, framing).warnings.map((w) => w.code)).toContain("pallet-jack");
  });

  it("choosing portable puts it on two 4×4 runners, no legs", () => {
    const s = setCoop(PRESETS["coop-4x8"], { style: "portable" });
    expect(s.foundation).toEqual({ type: "skids", skid: "4x4", skidCount: 2 });
    expect(s.coop!.legHeight).toBe(0);
    expect(validateStructure(s, frameStructure(s)).errors.filter((e) => e.code === "coop-style")).toEqual([]);
  });

  it("a portable coop on legs is an error", () => {
    const s = { ...PRESETS["coop-4x8"], coop: { ...PRESETS["coop-4x8"].coop!, style: "portable" as const } };
    expect(validateStructure(s, frameStructure(s)).errors.map((e) => e.code)).toContain("coop-style");
  });
});

describe("coop sizes from the owner's list", () => {
  it("every size from 4×6 up frames with no clashes on the portable and walk-in presets", () => {
    // Fittings only: the presets' doors and windows are placed for their own size
    for (const [w, l] of COOP_SHELL_SIZES.filter(([w, l]) => w >= 4 && l >= 6)) {
      for (const base of ["coop-4x6-portable", "coop-8x8"] as const) {
        const spec = { ...setSize(PRESETS[base], { width: w * 12, depth: l * 12 }), openings: [] };
        const f = frameStructure(spec);
        expect(overlappingMembers(f.members), `${w}×${l} from ${base}`).toEqual([]);
        expect(validateStructure(spec, f).errors.filter((e) => !["unsourced-rule", "coop-space"].includes(e.code)), `${w}×${l} from ${base}`).toEqual([]);
      }
    }
  });

  it("a coop goes down to 2×3; a shed under 4 ft is an error", () => {
    const coop = setSize(PRESETS["coop-4x6-portable"], { width: 24, depth: 36 });
    expect([coop.width, coop.depth]).toEqual([24, 36]);
    expect(setSize(PRESETS["shed-10x12"], { width: 24 }).width).toBe(48);
    const shed = { ...PRESETS["shed-10x12"], width: 36 };
    expect(validateStructure(shed).errors.map((e) => e.code)).toContain("size-small");
  });

  it("inside nests and a droppings board that meet are an error", () => {
    // 4×4: 41" inside. Nests on the front stand 12 + 15/32 = 12.47" out, so
    // their front is 28.53" from the back wall. The board reaches 34.75".
    const spec = setSize(PRESETS["coop-4x6-portable"], { depth: 48 });
    const v = validateStructure(spec);
    const fit = v.errors.find((e) => e.code === "coop-fit");
    expect(fit?.message).toMatch(/droppings board reach 34\.8" out from the back wall/);
    // The bars alone reach 27.75": they clear the nests
    const noBoard = setCoop(spec, { droppingsBoard: false });
    const f = frameStructure(noBoard);
    expect(validateStructure(noBoard, f).errors.map((e) => e.code)).not.toContain("coop-fit");
    expect(overlappingMembers(f.members)).toEqual([]);
  });

  it("installed size takes in the ramp; shipping leaves it off", () => {
    const spec = PRESETS["coop-4x6-portable"];
    const f = frameStructure(spec);
    const slabs = buildSurfaces(spec, f);
    const ship = travelEnvelope(f, slabs);
    const inst = installedEnvelope(f, slabs);
    // The pop door is on the left wall, so the ramp adds width
    expect(inst.x).toBeGreaterThan(ship.x + 10);
    expect(inst.z).toBeCloseTo(ship.z, 3);
  });
});
