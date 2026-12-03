import { describe, expect, it } from "vitest";
import { BLUEPRINT, BLUEPRINT_STEPS, doneSteps, paybackRentals, pyramidRows, rankFor, type BlueprintFacts } from "./tote-blueprint";

const none = Object.fromEntries(
  [...new Set(BLUEPRINT_STEPS.flatMap((s) => (s.auto ? [s.auto] : [])))].map((k) => [k, false]),
) as unknown as BlueprintFacts;

describe("Business Blueprint", () => {
  it("has unique step ids and fills a full pyramid", () => {
    const ids = BLUEPRINT_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(BLUEPRINT_STEPS).toHaveLength(55);
    expect(pyramidRows(55)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(pyramidRows(7)).toEqual([4, 3]);
  });

  it("counts checked steps, and auto steps only from what the dashboard sees", () => {
    const done = doneSteps(["bm-lines", "ag-payments"], { ...none, serviceArea: true });
    expect(done.has("bm-lines")).toBe(true);
    expect(done.has("bm-area")).toBe(true);
    // Auto steps can't be checked by hand
    expect(done.has("ag-payments")).toBe(false);
  });

  it("earns a level's rank once every step in it is done", () => {
    const first = BLUEPRINT[0];
    const facts = { ...none, serviceArea: true };
    const manual = first.steps.filter((s) => !s.auto).map((s) => s.id);
    expect(rankFor(doneSteps(manual.slice(1), facts))).toMatchObject({ rank: "New owner", levelsDone: 0, current: first });
    expect(rankFor(doneSteps(manual, facts))).toMatchObject({ rank: first.rank, levelsDone: 1, current: BLUEPRINT[1] });
  });

  it("works out tote payback", () => {
    expect(paybackRentals(1500, 12900, 30)).toBe(4);
    expect(paybackRentals(0, 12900, 30)).toBeNull();
  });
});
