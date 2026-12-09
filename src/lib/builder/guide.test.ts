import { describe, expect, it } from "vitest";
import { piecesOfPart, planBuildKey, planProgressKey } from "@/lib/builder/guide";
import { readProgress } from "@/lib/guide-progress";

const step = (n: number, pieceIds: string[]) => ({ id: `step-${n}`, pieceIds });

describe("custom guide", () => {
  const plan = { name: "Garage shelf", steps: [step(1, []), step(2, ["a", "b"]), step(3, ["c"])] };

  it("keeps a design's progress under the same key, and an edited design's apart", () => {
    expect(planBuildKey(plan)).toBe(planBuildKey({ ...plan, steps: plan.steps.map((s) => ({ ...s })) }));
    expect(planBuildKey(plan)).toMatch(/^custom:[0-9a-z]+$/);
    expect(planBuildKey({ ...plan, steps: [step(1, []), step(2, ["a", "b", "d"]), step(3, ["c"])] })).not.toBe(planBuildKey(plan));
    expect(planBuildKey({ ...plan, name: "Garage shelf 2" })).not.toBe(planBuildKey(plan));
    expect(planProgressKey(plan)).toBe(`sn-builder-guide:${planBuildKey(plan)}`);
  });

  it("reads saved progress against the plan's steps", () => {
    expect(readProgress(JSON.stringify({ step: 2, done: ["step-1", "step-9"] }), plan.steps)).toEqual({ step: 2, done: ["step-1"] });
  });

  it("finds a part's pieces in a step", () => {
    expect(piecesOfPart(plan.steps[1], "A", { a: "A", b: "B", c: "A" })).toEqual(["a"]);
  });
});
