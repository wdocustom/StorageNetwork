import { describe, expect, it } from "vitest";
import {
  cleanCut,
  collectibleNetworkCutCents,
  cutProblem,
  describeNetworkCut,
  locationSlugIdea,
  networkCutCents,
  networkLocationName,
} from "./tote-network";

describe("networkCutCents", () => {
  it("takes a percent of the booking", () => {
    expect(networkCutCents({ type: "percent", value: 10 }, 12900)).toBe(1290);
    expect(networkCutCents({ type: "percent", value: 12.5 }, 9900)).toBe(1238);
  });
  it("takes a flat amount in dollars", () => {
    expect(networkCutCents({ type: "flat", value: 25 }, 12900)).toBe(2500);
  });
  it("never takes more than the booking", () => {
    expect(networkCutCents({ type: "flat", value: 200 }, 7900)).toBe(7900);
  });
  it("is zero for no cut", () => {
    expect(networkCutCents({ type: "percent", value: 0 }, 12900)).toBe(0);
  });
});

describe("collectibleNetworkCutCents", () => {
  it("rides on the card payment when it fits with our fee", () => {
    expect(collectibleNetworkCutCents({ totalCents: 10000, platformFeeCents: 1000, cutCents: 2000 })).toBe(2000);
  });
  it("collects only what fits beside our fee", () => {
    expect(collectibleNetworkCutCents({ totalCents: 5000, platformFeeCents: 500, cutCents: 5000 })).toBe(4500);
  });
  it("is zero when there's no room", () => {
    expect(collectibleNetworkCutCents({ totalCents: 500, platformFeeCents: 500, cutCents: 100 })).toBe(0);
  });
});

describe("cutProblem / cleanCut", () => {
  it("accepts sensible cuts", () => {
    expect(cutProblem({ type: "percent", value: 15 })).toBeNull();
    expect(cutProblem({ type: "flat", value: 20 })).toBeNull();
  });
  it("rejects bad ones", () => {
    expect(cutProblem({ type: "percent", value: 60 })).toMatch(/up to 50%/);
    expect(cutProblem({ type: "flat", value: 900 })).toMatch(/\$500/);
    expect(cutProblem({ type: "percent", value: -1 })).toBeTruthy();
    expect(cutProblem({ type: "other", value: 1 })).toBeTruthy();
    expect(cutProblem({ type: "flat", value: "abc" })).toBeTruthy();
  });
  it("rounds to cents", () => {
    expect(cleanCut({ type: "flat", value: "12.345" })).toEqual({ type: "flat", value: 12.35 });
    expect(cleanCut({ type: "nope", value: 5 })).toEqual({ type: "percent", value: 5 });
  });
});

describe("names", () => {
  it("describes a cut", () => {
    expect(describeNetworkCut({ type: "percent", value: 10 })).toBe("10% of each booking");
    expect(describeNetworkCut({ type: "flat", value: 12.5 })).toBe("$12.5 per booking");
    expect(describeNetworkCut({ type: "flat", value: 25 })).toBe("$25 per booking");
  });
  it("names a location after the network", () => {
    expect(networkLocationName("Acme Totes", "Dallas")).toBe("Acme Totes Dallas");
    expect(networkLocationName("Acme Totes Dallas", "Dallas")).toBe("Acme Totes Dallas");
    expect(networkLocationName("Acme Totes", "")).toBe("Acme Totes");
  });
  it("suggests a subdomain", () => {
    expect(locationSlugIdea("Acme Totes!", "Fort Worth")).toBe("acme-totes-fort-worth");
  });
});
