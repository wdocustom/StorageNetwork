import { describe, expect, it } from "vitest";
import { COMPARISONS, FIT_QUESTIONS, FIT_STAGES, STAGE_CTA, STAGE_OPENING, STAGE_ORDER, cleanAnswers, comparisonsFor, parseStage, stageFor } from "./rentals-fit";

describe("parseStage", () => {
  it("accepts the four deep links only", () => {
    expect(FIT_STAGES.map((s) => parseStage(s))).toEqual(["1", "2", "3-volume", "3-network"]);
    expect(parseStage(["2", "1"])).toBe("2");
    expect(parseStage("3")).toBeNull();
    expect(parseStage(undefined)).toBeNull();
  });
});

describe("stageFor", () => {
  it("texts and DMs with low volume is stage 1", () => {
    expect(stageFor({ booking: "manual", volume: "0-10", need: "launch", brand: "no" })).toBe("1");
  });
  it("an own website is stage 2", () => {
    expect(stageFor({ booking: "website", volume: "10-40", need: "after", brand: "yes" })).toBe("2");
    expect(stageFor({ booking: "manual", volume: "0-10", need: "demand", brand: "yes" })).toBe("2");
  });
  it("40+ bookings or high volume is 3-volume", () => {
    expect(stageFor({ booking: "website", volume: "40+", need: "after", brand: "yes" })).toBe("3-volume");
    expect(stageFor({ booking: "volume", volume: "10-40", need: "demand", brand: "yes" })).toBe("3-volume");
  });
  it("a brand, blueprint or network wins over volume", () => {
    expect(stageFor({ booking: "network", volume: "0-10" })).toBe("3-network");
    expect(stageFor({ booking: "volume", volume: "40+", brand: "multi" })).toBe("3-network");
    expect(stageFor({ booking: "website", need: "turnkey" })).toBe("3-network");
  });
});

describe("cleanAnswers", () => {
  it("keeps only known keys and options", () => {
    expect(cleanAnswers({ booking: "website", volume: "lots", brand: "yes", extra: "x" })).toEqual({ booking: "website", brand: "yes" });
    expect(cleanAnswers(null)).toEqual({});
  });
});

describe("result content", () => {
  it("every stage has an opening, all four comparisons once, and a path", () => {
    for (const s of FIT_STAGES) {
      expect(STAGE_OPENING[s].headline).toBeTruthy();
      expect(new Set(STAGE_ORDER[s]).size).toBe(4);
      expect(comparisonsFor(s)).toHaveLength(4);
    }
    expect(STAGE_CTA["3-network"]).toBeNull();
    expect(STAGE_CTA["1"]?.href).toContain("/rentals/join");
  });
  it("copy stays within what the platform does", () => {
    const text = JSON.stringify({ FIT_QUESTIONS, STAGE_OPENING, COMPARISONS, STAGE_CTA });
    expect(text).not.toMatch(/\bAI\b|artificial intelligence/i);
    expect(text).not.toMatch(/route optimi/i);
    expect(text).not.toMatch(/automatically charge/i);
    expect(text).not.toMatch(/rev(enue)?[- ]share/i);
  });
});
