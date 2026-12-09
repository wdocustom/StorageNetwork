// The designer's starting point: a coop sized for a flock, and the shed /
// coop toggle returning to the last design of each kind.

import { afterEach, describe, expect, it } from "vitest";
import { coopRoomy, FLOCK_BANDS, setCoop, sizeForFlock, startCoop } from "@/lib/structures/designer/edits";
import { kindKey, loadKind, saveKind } from "@/lib/structures/designer/storage";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { planOpenings } from "@/lib/structures/render/plan";
import { validateStructure } from "@/lib/structures/validate";

const shed = PRESETS["shed-10x12"];

describe("startCoop", () => {
  it("sizes a raised coop for a small flock", () => {
    // 4 hens: 16 sq ft = 2304 sq in; 4×4 gives 41 × 41 = 1681, 4×6 gives 41 × 65 = 2665
    const four = startCoop(shed, { hens: 4, style: "raised" });
    expect(four).toMatchObject({ kind: "coop", width: 48, depth: 72 });
    expect(four.coop).toMatchObject({ birds: 4, style: "raised", birdSize: "standard" });
    expect(four.foundation.type).toBe("legs");
    expect(coopRoomy(four)).toBe(true);
  });

  it("sizes a walk-in for a large flock", () => {
    const twenty = startCoop(shed, { hens: 20, style: "walk-in" });
    expect([twenty.width, twenty.depth]).toEqual([96, 144]);
    expect(twenty.coop!.nests.count).toBe(5);
    expect(twenty.foundation.type).toBe("gravel-skids");
  });

  it("bantams need less room, large breeds more", () => {
    const bantam = startCoop(shed, { hens: 10, style: "walk-in", birdSize: "bantam" });
    const large = startCoop(shed, { hens: 10, style: "walk-in", birdSize: "large" });
    expect(bantam.width * bantam.depth).toBeLessThanOrEqual(large.width * large.depth);
    expect(large.coop!.birdSize).toBe("large");
  });

  it("says when a raised coop is too small for the flock", () => {
    expect(coopRoomy(startCoop(shed, { hens: 30, style: "raised" }))).toBe(false);
    expect(coopRoomy(startCoop(shed, { hens: 30, style: "walk-in" }))).toBe(true);
  });

  it("a shrinking coop keeps its openings apart, vents cut to the flock", () => {
    // The 4×8's two 36" vents give 6 sq ft; 4 hens need 4, so they come
    // down to 24"; the pop door no longer lands on the left vent
    const four = sizeForFlock(setCoop(PRESETS["coop-4x8"], { birds: 4 }));
    expect([four.width, four.depth]).toEqual([48, 72]);
    expect(four.openings.filter((o) => o.type === "vent").map((o) => o.width)).toEqual([24, 24]);
    expect(frameStructure(four).issues.filter((i) => i.code === "opening-overlap")).toEqual([]);
  });

  it("a bank of nests too long for a header goes inside", () => {
    const thirty = startCoop(shed, { hens: 30, style: "walk-in" });
    expect(thirty.coop!.nests).toMatchObject({ count: 8, access: "interior" });
    expect(startCoop(shed, { hens: 20, style: "walk-in" }).coop!.nests.access).toBe("exterior-lid");
  });

  it("keeps the site and finishes", () => {
    const painted = { ...shed, finishes: { ...shed.finishes, sidingColor: "sage" as const } };
    expect(startCoop(painted, { hens: 6, style: "raised" }).finishes.sidingColor).toBe("sage");
  });

  it("every flock band starts a coop that frames and nothing in it is an error but the unsourced rules", () => {
    for (const b of FLOCK_BANDS) {
      for (const style of ["raised", "walk-in"] as const) {
        const spec = startCoop(shed, { hens: b.hens, style });
        if (style === "raised" && !coopRoomy(spec)) continue;
        const framing = frameStructure(spec);
        const errors = validateStructure(spec, framing).errors.map((e) => e.code).filter((c) => c !== "unsourced-rule" && c !== "design-basis");
        expect(errors, `${b.label} ${style}`).toEqual([]);
        expect(planOpenings(spec, framing).filter((o) => o.unframed), `${b.label} ${style}`).toEqual([]);
      }
    }
  });
});

describe("kept design per kind", () => {
  const store = new Map<string, string>();
  const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true });
  afterEach(() => store.clear());

  it("returns the last design of a kind", () => {
    expect(loadKind("coop")).toBeNull();
    const coop = startCoop(shed, { hens: 6, style: "raised" });
    saveKind(coop);
    saveKind(shed);
    expect(loadKind("coop")).toEqual(coop);
    expect(loadKind("shed")).toEqual(shed);
  });

  it("ignores a kept design of the wrong kind or a broken one", () => {
    store.set(kindKey("coop"), JSON.stringify(shed));
    expect(loadKind("coop")).toBeNull();
    store.set(kindKey("shed"), "{not json");
    expect(loadKind("shed")).toBeNull();
  });
});
