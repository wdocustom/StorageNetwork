import { describe, expect, it } from "vitest";
import { FIT_STAGES, FIT_STEPS, STAGE_CHOICES, STAGE_CTA, STAGE_INTRO, cleanAnswers, handCounts, parseStage, todayFor } from "./rentals-fit";

describe("parseStage", () => {
  it("accepts the four deep links only", () => {
    expect(FIT_STAGES.map((s) => parseStage(s))).toEqual(["1", "2", "3-volume", "3-network"]);
    expect(parseStage(["2", "1"])).toBe("2");
    expect(parseStage("3")).toBeNull();
    expect(parseStage(undefined)).toBeNull();
  });
});

describe("cleanAnswers", () => {
  it("keeps only a known stage", () => {
    expect(cleanAnswers({ stage: "3-volume", extra: "x" })).toEqual({ stage: "3-volume" });
    expect(cleanAnswers({ stage: "9" })).toEqual({});
    expect(cleanAnswers(null)).toEqual({});
  });
});

describe("one booking, two ways", () => {
  it("every stage has a choice, an intro and a next step", () => {
    expect(STAGE_CHOICES.map((c) => c.stage)).toEqual(FIT_STAGES);
    for (const s of FIT_STAGES) expect(STAGE_INTRO[s]).toBeTruthy();
    expect(STAGE_CTA["3-network"]).toBeNull();
    expect(STAGE_CTA["1"]?.href).toContain("/rentals/join");
  });
  it("text-and-DM operators see their own first step", () => {
    const first = FIT_STEPS[0];
    expect(todayFor(first, "1").text).toMatch(/text/i);
    expect(todayFor(first, "2").text).toMatch(/form/i);
  });
  it("counts what's done by hand each way", () => {
    expect(handCounts("2")).toEqual({ today: 17, network: 3 });
    expect(handCounts("1").network).toBe(3);
    expect(handCounts("1").today).toBeGreaterThan(handCounts("1").network);
  });
  it("copy stays within what the platform does", () => {
    const text = JSON.stringify({ STAGE_CHOICES, STAGE_INTRO, FIT_STEPS, STAGE_CTA });
    expect(text).not.toMatch(/\bAI\b|artificial intelligence/i);
    expect(text).not.toMatch(/route optimi/i);
    expect(text).not.toMatch(/automatically charge/i);
    expect(text).not.toMatch(/rev(enue)?[- ]share/i);
  });
});

describe("Tote Manager is included with every plan", () => {
  it("is on for every business, add-on subscription or not", async () => {
    const { toteManagerOn } = await import("./tote-business");
    expect(toteManagerOn({ totes_addon_status: "none", network_id: null })).toBe(true);
    expect(toteManagerOn({ totes_addon_status: "canceled", network_id: null })).toBe(true);
    expect(toteManagerOn({})).toBe(true);
  });
});
