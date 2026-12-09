import { describe, expect, it } from "vitest";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { designSummary, feetInches } from "@/lib/structures/summary";
import type { StructureSpec } from "@/lib/structures/spec";

const preset = (id: keyof typeof PRESETS): StructureSpec => structuredClone(PRESETS[id]) as StructureSpec;
const summary = (spec: StructureSpec) => designSummary(spec, frameStructure(spec));
const row = (spec: StructureSpec, section: string, label: string) => summary(spec).find((s) => s.id === section)?.rows.find((r) => r.label === label)?.value;

describe("design summary", () => {
  it("a shed has no flock or run, and every section links to its tab", () => {
    const s = summary(preset("shed-10x12"));
    expect(s.map((x) => x.id)).toEqual(["size", "roof", "openings", "walls", "site"]);
    for (const x of s) {
      expect(x.tab).toBe(x.id);
      expect(x.rows.length).toBeGreaterThan(0);
      for (const r of x.rows) expect(r.value).not.toMatch(/undefined|NaN|null/);
    }
  });

  it("a coop reads back its flock and run", () => {
    const spec = preset("coop-8x8");
    expect(summary(spec).map((x) => x.id)).toEqual(["size", "flock", "run", "roof", "openings", "walls", "site"]);
    expect(row(spec, "flock", "Birds")).toBe("12 standard hens");
    spec.coop!.mesh = "chicken-wire";
    spec.coop!.popDoorOpener = "automatic";
    expect(row(spec, "flock", "Mesh")).toBe("Chicken wire");
    expect(row(spec, "flock", "Pop door")).toBe("Automatic opener");
    delete spec.coop!.run;
    expect(row(spec, "run", "Run")).toBe("None");
  });

  it("says what the engine sized", () => {
    const spec = preset("shed-10x12");
    spec.floor.joist = "auto";
    spec.roof.rafter = "auto";
    const f = frameStructure(spec);
    expect(row(spec, "walls", "Floor joists")).toBe(`${f.floor.joist.replace("x", "×")} at ${f.floor.spacing}″, sized for the span`);
    expect(row(spec, "roof", "Rafters")).toContain("sized for the span");
  });

  it("lists every opening and accent wall", () => {
    const spec = preset("shed-12x16");
    spec.finishes.perWall = { back: { color: "sage" } };
    const s = summary(spec);
    expect(s.find((x) => x.id === "openings")!.rows).toHaveLength(spec.openings.length);
    expect(row(spec, "walls", "Back wall")).toBe("Sage");
  });

  it("reads every preset without gaps", () => {
    for (const id of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
      for (const x of summary(preset(id))) for (const r of x.rows) expect(`${id} ${r.label}: ${r.value}`).not.toMatch(/undefined|NaN|null|: $/);
    }
  });

  it("feet and inches", () => {
    expect(feetInches(97.125)).toBe("8′ 1⅛″");
    expect(feetInches(96)).toBe("8′");
    expect(feetInches(30)).toBe("30″");
    expect(feetInches(0.5)).toBe("½″");
    expect(feetInches(79.25)).toBe("6′ 7¼″");
  });
});
