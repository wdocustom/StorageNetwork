import { describe, expect, it } from "vitest";
import { boardCut } from "@/lib/structures/board-cut";
import { startCoop } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC } from "@/lib/structures/spec";

describe("angled boards as they're marked", () => {
  it("a knee brace: 45° each end slanting toward each other, on the 3-1/2\" face, 17\" and 10\" edges", () => {
    const f = frameStructure(startCoop(DEFAULT_SPEC, { hens: 6, style: "raised" }));
    const brace = f.members.find((m) => m.role === "leg-brace")!;
    const c = boardCut(brace)!;
    expect(c.face).toEqual({ name: "face", size: 3.5 });
    expect(c.width).toBeCloseTo(3.5, 6);
    expect(c.ends.map((e) => Math.round(e.degrees))).toEqual([45, 45]);
    expect(Math.round(Math.max(c.top.to - c.top.from, c.bottom.to - c.bottom.from))).toBe(17);
    expect(Math.round(Math.min(c.top.to - c.top.from, c.bottom.to - c.bottom.from))).toBe(10);
    expect(c.steps[1]).toContain('17"');
    expect(c.steps[2]).toContain('10"');
  });

  it("every angled piece in the presets reads back the angle its cut says", () => {
    for (const spec of Object.values(PRESETS)) {
      for (const m of frameStructure(spec).members) {
        if (m.cut.kind !== "angle") continue;
        const c = boardCut(m);
        if (!c) continue;
        const most = Math.max(...c.ends.map((e) => e.degrees));
        expect(Math.abs(most - Math.max(m.cut.degrees, m.cut.degrees2 ?? 0))).toBeLessThan(0.5);
      }
    }
  });

  it("leaves square pieces alone", () => {
    const stud = frameStructure(PRESETS[Object.keys(PRESETS)[0] as keyof typeof PRESETS]).members.find((m) => m.role === "stud")!;
    expect(boardCut(stud)).toBeNull();
  });
});
