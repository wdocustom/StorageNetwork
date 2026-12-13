import { describe, expect, it } from "vitest";
import { buildProgress, markStep, readBuildDone } from "@/lib/structures/build-progress";
import { progressSteps } from "@/lib/server/structure-guide";
import { PRESETS } from "@/lib/structures/presets";

describe("build progress", () => {
  const steps = progressSteps(PRESETS["shed-10x12"]);

  it("reads only step ids with real times", () => {
    expect(readBuildDone({ site: "2026-12-01T10:00:00.000Z", "Bad Id": "2026-12-01T10:00:00.000Z", skids: "soon", floor: 3 })).toEqual({ site: "2026-12-01T10:00:00.000Z" });
    expect(readBuildDone(null)).toEqual({});
    expect(readBuildDone(["site"])).toEqual({});
  });

  it("keeps when a step was first marked, and unmarks", () => {
    const first = markStep({}, "site", true, new Date("2026-12-01T10:00:00Z"));
    expect(markStep(first, "site", true, new Date("2026-12-05T10:00:00Z")).site).toBe("2026-12-01T10:00:00.000Z");
    expect(markStep(first, "site", false, new Date())).toEqual({});
  });

  it("counts by phase, in the guide's order, ignoring steps the design no longer has", () => {
    const done = { [steps[0].id]: "2026-12-01T10:00:00.000Z", [steps[1].id]: "2026-12-03T10:00:00.000Z", gone: "2026-12-09T10:00:00.000Z" };
    const p = buildProgress(steps, done);
    expect(p.total).toBe(steps.length);
    expect(p.done).toBe(2);
    expect(p.lastAt).toBe("2026-12-03T10:00:00.000Z");
    expect(p.phases[0].name).toBe("Site and foundation");
    expect(p.phases.reduce((n, x) => n + x.total, 0)).toBe(steps.length);
    expect(p.phases.reduce((n, x) => n + x.done, 0)).toBe(2);
  });
});
