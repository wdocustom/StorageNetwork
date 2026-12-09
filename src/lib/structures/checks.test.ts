// The checks list: every check, passed or not, and the unsourced rules apart.

import { describe, expect, it } from "vitest";
import { designChecks } from "@/lib/structures/checks";
import { addRun, setCoop, setRun, startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS, type PresetId } from "@/lib/structures/presets";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const run = (spec: StructureSpec) => {
  const f = frameStructure(spec);
  const v = validateStructure(spec, f);
  return { r: designChecks(spec, f, v), v };
};
const byId = (spec: StructureSpec, id: string) => run(spec).r.checks.find((c) => c.id === id);

describe("designChecks", () => {
  it("a shed: structure and site checks, no coop or run", () => {
    const { r } = run(PRESETS["shed-10x12"]);
    const groups = new Set(r.checks.map((c) => c.group));
    expect(groups.has("Structure") && groups.has("Site")).toBe(true);
    expect(groups.has("Coop") || groups.has("Run")).toBe(false);
    expect(r.counts.ok + r.counts.read + r.counts.fix).toBe(r.checks.length);
  });

  it("passing checks say what they came to", () => {
    const coop = addRun(PRESETS["coop-8x8"]);
    expect(byId(coop, "run-space")).toMatchObject({ status: "ok", detail: expect.stringMatching(/of 120 sq ft/) });
    expect(byId(coop, "floor")!.detail).toMatch(/spanning/);
    expect(byId(coop, "mesh")!.detail).toMatch(/1\/2" hardware cloth on the vents and run/);
  });

  it("warnings are worth a read, errors are to fix", () => {
    const coop = addRun(PRESETS["coop-8x8"]);
    expect(byId(setCoop(coop, { mesh: "chicken-wire" }), "mesh")).toMatchObject({ status: "read", tab: "flock" });
    expect(byId(setRun(coop, { side: "back" }), "run-way-in")).toMatchObject({ status: "fix", tab: "run" });
  });

  it("keeps unsourced rules apart from what the design can fix", () => {
    const { r, v } = run(addRun(PRESETS["coop-8x8"]));
    expect(r.sourcing.length).toBeGreaterThan(0);
    expect(r.sourcing.every((i) => i.code === "unsourced-rule" || i.code === "design-basis")).toBe(true);
    // The presets have nothing for the buyer to fix: their errors are all sourcing
    expect(r.counts.fix).toBe(0);
    expect(v.ok).toBe(false);
  });

  it("drops no issue: every one is in some check", () => {
    const specs: StructureSpec[] = [
      ...(Object.keys(PRESETS) as PresetId[]).map((id) => PRESETS[id]),
      setRun(addRun(PRESETS["coop-8x8"]), { side: "back", roof: "none", length: 24 }),
      setCoop(addRun(PRESETS["coop-4x8"]), { mesh: "chicken-wire", birds: 30 }),
      startCoop(PRESETS["shed-10x12"], { hens: 30, style: "raised" }),
      { ...PRESETS["shed-10x12"], wallHeight: 140 },
    ];
    for (const spec of specs) {
      const { r, v } = run(spec);
      const shown = r.checks.flatMap((c) => c.messages);
      for (const i of [...v.errors, ...v.warnings]) {
        if (i.code === "unsourced-rule" || i.code === "design-basis") continue;
        expect(shown, `${spec.name}: ${i.code}`).toContain(i.message);
      }
    }
  });

  it("an issue no check knows becomes its own", () => {
    const spec = PRESETS["shed-10x12"];
    const f = frameStructure(spec);
    const v = validateStructure(spec, f);
    const odd = { ...v, warnings: [...v.warnings, { level: "warning" as const, code: "new-thing", ref: "roof", message: "Something new." }] };
    expect(designChecks(spec, f, odd).checks.find((c) => c.id.startsWith("other:new-thing"))).toMatchObject({ status: "read", tab: "roof", messages: ["Something new."] });
  });
});
