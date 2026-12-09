import { describe, expect, it } from "vitest";
import { designChecks } from "@/lib/structures/checks";
import { addRun, removeRun, setCoop, setRun, startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { tractorMaxRunLength } from "@/lib/structures/framing/run";
import { membersBounds } from "@/lib/structures/members";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, type StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const tractor = (hens = 6) => startCoop(DEFAULT_SPEC, { hens, style: "tractor" });
const codes = (s: StructureSpec) => {
  const v = validateStructure(s);
  return [...v.errors, ...v.warnings].filter((i) => i.code !== "unsourced-rule" && i.code !== "design-basis").map((i) => i.code);
};

describe("chicken tractor", () => {
  it("starts as a coop on legs with a low run and no people door, framing cleanly", () => {
    const s = tractor();
    expect(s.coop!.style).toBe("tractor");
    expect(s.foundation.type).toBe("legs");
    // Low (48"), raised just enough that its top rail clears the pop door on the coop's 24" legs
    expect(s.coop!.run).toMatchObject({ height: 56, door: false });
    expect(codes(s).filter((c) => c !== "wind-assumed")).toEqual([]);
  });

  it("lays two treated runners on the ground under the coop and run, past the run by the handle", () => {
    const s = tractor();
    const f = frameStructure(s);
    const t = f.run!.tractor!;
    const runners = f.members.filter((m) => m.role === "tractor-runner");
    expect(runners).toHaveLength(2);
    for (const r of runners) {
      expect(r.stock).toBe("pt-4x4");
      expect(membersBounds([r])!.min[1]).toBeCloseTo(0, 6);
      expect(r.length).toBeCloseTo(t.runnerLength, 6);
    }
    const D = s.coop!.run!.side === "front" || s.coop!.run!.side === "back" ? s.depth : s.width;
    expect(t.runnerLength).toBeCloseTo(D + 2 + s.coop!.run!.length + 24, 6);
    // Bolted to the coop's corner legs and the run's corner posts at least
    expect(t.bolted).toBeGreaterThanOrEqual(8);
    expect(t.wheels).toHaveLength(2);
  });

  it("sets no run post into the ground and lays no apron", () => {
    const f = frameStructure(tractor());
    for (const p of f.members.filter((m) => m.role === "run-post")) expect(membersBounds([p])!.min[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(f.run!.embed).toBe(0);
    expect(f.run!.apronSqFt).toBe(0);
    expect(f.run!.panels.some((p) => p.kind === "apron")).toBe(false);
  });

  it("keeps the run within what the runners carry, and says so when it's longer", () => {
    for (const hens of [4, 6, 10, 15]) {
      const s = tractor(hens);
      expect(s.coop!.run!.length, `${hens} hens`).toBeLessThanOrEqual(tractorMaxRunLength(s, s.coop!.run!.side));
      expect(codes(s), `${hens} hens`).not.toContain("tractor-length");
    }
    const long = setRun(tractor(), { length: 240 });
    expect(codes(long)).toContain("tractor-length");
  });

  it("can't lose its run, and a raised coop switched to a tractor gets a tractor's run", () => {
    const s = tractor();
    expect(removeRun(s)).toBe(s);
    const raised = addRun(PRESETS["coop-4x8"]);
    expect(raised.coop!.run!.height).toBeGreaterThan(48);
    const t = setCoop(raised, { style: "tractor" });
    expect(t.coop!.run).toMatchObject({ height: 56, door: false, side: raised.coop!.run!.side });
    expect(codes(t)).not.toContain("tractor-length");
  });

  it("lists wheels, bolts and the runners, and says what moving it means", () => {
    const s = tractor();
    const f = frameStructure(s);
    const t = takeoff(s, f, buildSurfaces(s, f));
    expect(t.lines.find((l) => l.key === "tractor-wheel")?.qty).toBe(2);
    expect(t.lines.find((l) => l.key === "tractor-carriage-bolt")?.qty).toBe(f.run!.tractor!.bolted * 2);
    expect(t.lines.some((l) => l.key === "run-apron")).toBe(false);
    expect(t.assumptions.join(" ")).toMatch(/fresh grass/);
    expect(t.assumptions.join(" ")).not.toMatch(/into the ground/);
  });

  it("shows a moving check, and the tractor rule waits on sourcing", () => {
    const s = tractor();
    const f = frameStructure(s);
    const v = validateStructure(s, f);
    const c = designChecks(s, f, v);
    expect(c.checks.find((x) => x.id === "tractor")).toMatchObject({ status: "ok" });
    expect(c.sourcing.some((i) => i.ref === "tractor")).toBe(true);
  });
});
