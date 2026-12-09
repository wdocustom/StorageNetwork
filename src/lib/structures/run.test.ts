// The coop's run: framing, checks, materials and the designer's edits.

import { describe, expect, it } from "vitest";
import { addRun, removeRun, setRun, startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { runLengthFor } from "@/lib/structures/framing/run";
import { overlappingMembers } from "@/lib/structures/members";
import { PRESETS } from "@/lib/structures/presets";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { RUN_FRAME } from "@/lib/structures/rules/coop";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

type Run = NonNullable<NonNullable<StructureSpec["coop"]>["run"]>;
const withRun = (id: keyof typeof PRESETS, run: Partial<Run> & Pick<Run, "side">): StructureSpec => {
  const p = PRESETS[id];
  return { ...p, coop: { ...p.coop!, run: { length: 120, height: 84, roof: "cloth", apron: "buried", door: true, ...run } } };
};
const codes = (spec: StructureSpec) => frameStructure(spec).issues.map((i) => i.code);

describe("run framing", () => {
  it("frames every roof on every coop with no member in another's space", () => {
    for (const [id, side] of [
      ["coop-4x8", "left"],
      ["coop-8x8", "front"],
      ["coop-10x12", "front"],
      ["coop-4x6-portable", "left"],
    ] as const) {
      for (const roof of ["cloth", "solid", "none"] as const) {
        const f = frameStructure(withRun(id, { side, roof, height: 48 }));
        expect(f.run, `${id} ${roof}`).not.toBeNull();
        expect(overlappingMembers(f.members), `${id} ${roof}`).toEqual([]);
      }
    }
  });

  it("posts at every corner and no further apart than RUN_FRAME allows", () => {
    // 8×8 coop, run 10 ft out: the coop side spans 96" (one bay), the ends 120" (two bays)
    const f = frameStructure(withRun("coop-8x8", { side: "front", door: false }));
    const posts = f.members.filter((m) => m.role === "run-post");
    expect(posts).toHaveLength(2 + 2 + 2);
    const xs = [...new Set(posts.map((p) => Math.round(p.position[0] * 100) / 100))].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(RUN_FRAME.value.maxPostSpacing);
    // Set into the ground
    for (const p of posts) expect(p.length).toBeGreaterThan(84);
  });

  it("frames the door between jamb posts, with no bottom rail across it", () => {
    const f = frameStructure(withRun("coop-8x8", { side: "front" }));
    expect(f.run!.door).toMatchObject({ s0: 33, s1: 63, height: RUN_FRAME.value.door.height });
    expect(f.members.filter((m) => m.role === "run-door")).toHaveLength(5);
    expect(f.members.filter((m) => m.label === "Run post (door jamb)")).toHaveLength(2);
  });

  it("a metal roof slopes away from the coop; the height is the far side", () => {
    const f = frameStructure(withRun("coop-8x8", { side: "front", roof: "solid" }));
    expect(f.run!.drop).toBeCloseTo((120 * RUN_FRAME.value.solidPitch) / 12);
    expect(f.run!.door!.height).toBe(RUN_FRAME.value.door.height);
    expect(f.run!.panels.filter((p) => p.kind === "roof")).toHaveLength(1);
    expect(f.members.filter((m) => m.role === "run-joist").every((m) => m.profile !== undefined)).toBe(true);
  });

  it("needs the pop door on its wall", () => {
    expect(codes(withRun("coop-8x8", { side: "front" }))).not.toContain("run-pop-door");
    expect(codes(withRun("coop-8x8", { side: "back" }))).toContain("run-pop-door");
  });

  it("warns when the run is short of the flock's room, or open on top", () => {
    // 12 birds × 10 sq ft = 120; 8 ft × 10 ft is 80
    expect(codes(withRun("coop-8x8", { side: "front" }))).toContain("run-space");
    expect(codes(withRun("coop-8x8", { side: "front", length: 180 }))).not.toContain("run-space");
    expect(codes(withRun("coop-8x8", { side: "front", roof: "none" }))).toContain("run-open-top");
  });

  it("can't stand above the coop's walls", () => {
    // The portable coop's walls are 60" on 4×4 runners
    expect(codes(withRun("coop-4x6-portable", { side: "left", height: 84 }))).toContain("run-height");
    expect(codes(withRun("coop-4x6-portable", { side: "left", height: 48 }))).not.toContain("run-height");
  });

  it("closes under a raised coop's floor", () => {
    const raised = frameStructure(withRun("coop-4x8", { side: "left" }));
    const walkIn = frameStructure(withRun("coop-8x8", { side: "front" }));
    expect(raised.run!.panels.filter((p) => p.kind === "cloth")).toHaveLength(walkIn.run!.panels.filter((p) => p.kind === "cloth").length + 1);
  });
});

describe("run checks and materials", () => {
  it("reports the run's placeholder frame rule, and nothing else new", () => {
    const spec = withRun("coop-8x8", { side: "front", length: 180 });
    const refs = validateStructure(spec).errors.map((e) => e.ref);
    expect(refs).toContain("run-frame");
    expect(validateStructure(spec).errors.filter((e) => e.ref === "run")).toEqual([]);
  });

  it("lists the run's lumber, cloth, apron and door hardware under Run", () => {
    const spec = withRun("coop-8x8", { side: "front", roof: "solid" });
    const f = frameStructure(spec);
    const t = takeoff(spec, f, buildSurfaces(spec, f));
    const run = t.lines.filter((l) => l.group === "run");
    const keys = run.map((l) => l.key);
    expect(keys).toEqual(expect.arrayContaining(["run-cloth", "run-apron", "run-door-hinge", "run-door-latch"]));
    expect(keys.some((k) => k.startsWith("metal-panel-"))).toBe(true);
    expect(run.some((l) => /4×4 Treated/.test(l.label))).toBe(true);
    expect(t.assumptions.some((a) => /frost line/.test(a))).toBe(true);
  });
});

describe("run edits", () => {
  it("adds a run on the pop door's wall, sized for the flock", () => {
    const spec = addRun(PRESETS["coop-8x8"]);
    const run = spec.coop!.run!;
    expect(run.side).toBe("front");
    // 12 birds × 10 sq ft over a 96" wall: 180"
    expect(run.length).toBe(runLengthFor(PRESETS["coop-8x8"], "front"));
    expect(run.length).toBe(180);
    expect(codes(spec)).not.toContain("run-space");
  });

  it("starts no taller than the coop allows, and keeps a change there", () => {
    const portable = addRun(PRESETS["coop-4x6-portable"]);
    expect(codes(portable)).not.toContain("run-height");
    const tall = setRun(portable, { height: 120 });
    expect(codes(tall)).not.toContain("run-height");
    expect(tall.coop!.run!.height).toBeLessThan(120);
  });

  it("removes the run", () => {
    expect(removeRun(addRun(PRESETS["coop-8x8"])).coop!.run).toBeUndefined();
  });

  it("a new coop from the starter comes with its run", () => {
    expect(startCoop(PRESETS["shed-10x12"], { hens: 6, style: "raised" }).coop!.run).toMatchObject({ side: "left", roof: "cloth", door: true });
  });
});
