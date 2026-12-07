import { describe, expect, it } from "vitest";
import {
  BLUEPRINT,
  BLUEPRINT_STEPS,
  STARTING_RANK,
  blueprintFreeForBusinesses,
  doneSteps,
  paybackRentals,
  pyramidRows,
  rankFor,
  stepLinks,
  type BlueprintFacts,
} from "./tote-blueprint";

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
    expect(rankFor(doneSteps(manual.slice(1), facts))).toMatchObject({ rank: STARTING_RANK, levelsDone: 0, current: first });
    expect(rankFor(doneSteps(manual, facts))).toMatchObject({ rank: first.rank, levelsDone: 1, current: BLUEPRINT[1] });
  });

  it("works out tote payback", () => {
    expect(paybackRentals(1500, 12900, 30)).toBe(4);
    expect(paybackRentals(0, 12900, 30)).toBeNull();
  });
});

describe("Blueprint ownership without a business", () => {
  it("checks every step by hand when there are no dashboard facts", () => {
    const auto = BLUEPRINT_STEPS.find((s) => s.auto)!;
    expect(doneSteps([auto.id], null).has(auto.id)).toBe(true);
    expect(doneSteps([], null).has(auto.id)).toBe(false);
  });

  it("is free for businesses through Jan 30, 2027 (Central) and not on Jan 31", () => {
    expect(blueprintFreeForBusinesses(new Date("2027-01-30T23:59:00-06:00"))).toBe(true);
    expect(blueprintFreeForBusinesses(new Date("2027-01-31T00:00:00-06:00"))).toBe(false);
  });

  it("ends on the Warehouse Buffett rank, with a unique rank per level", () => {
    expect(BLUEPRINT[BLUEPRINT.length - 1].rank).toBe("Warehouse Buffett");
    expect(new Set(BLUEPRINT.map((l) => l.rank)).size).toBe(BLUEPRINT.length);
    for (const l of BLUEPRINT) expect(l.rankLine.length).toBeGreaterThan(0);
  });
});

describe("stepLinks", () => {
  const llc = BLUEPRINT_STEPS.find((s) => s.id === "su-llc")!;
  const apartments = BLUEPRINT_STEPS.find((s) => s.id === "rp-list")!;

  it("fills local searches from the owner's city and state", () => {
    const { links, needPlace } = stepLinks(apartments, { city: "Omaha", state: "Nebraska" });
    expect(needPlace).toBe(0);
    expect(links[0]).toEqual({
      label: "Apartment complexes in Omaha",
      url: "https://www.google.com/maps/search/?api=1&query=apartment%20complexes%20in%20Omaha%2C%20Nebraska",
      local: true,
    });
    expect(stepLinks(llc, { city: null, state: "Nebraska" }).links[0].url).toBe(
      "https://www.google.com/search?q=Nebraska%20secretary%20of%20state%20LLC%20filing"
    );
  });

  it("holds local links back until the place is known, keeping fixed ones", () => {
    const r = stepLinks(llc, { city: null, state: null });
    expect(r.needPlace).toBe(1);
    expect(r.links.every((l) => !l.local && l.url.startsWith("https://"))).toBe(true);
    expect(stepLinks(apartments, { city: null, state: "Nebraska" }).links).toHaveLength(0);
  });

  it("only links to https pages", () => {
    for (const s of BLUEPRINT_STEPS) for (const l of stepLinks(s, { city: "Omaha", state: "Nebraska" }).links) expect(l.url).toMatch(/^https:\/\//);
  });
});
