import { describe, expect, it } from "vitest";
import { normalizeLeadPack, type LeadPack } from "./lead-pack";
import { FOLLOW_UPS_PER_DAY, groupKind, packContacts, packPackageRows, periodDays } from "./pack-signup";

function pack(over: Record<string, unknown> = {}): LeadPack {
  const r = normalizeLeadPack({
    business: { name: "Pine Totes", area: "Mesa, AZ" },
    packages: [
      { name: "Home", totes: 30, price_cents: 12900, period: "1 week" },
      { name: "Home", totes: 30, price_cents: 19900, period: "per 2 weeks" },
      { name: "Studio", totes: 15, price_cents: 7900, period: "per week" },
    ],
    groups: [
      { title: "Listing agents", leads: [{ name: "No Contact Realty" }, ...Array.from({ length: 6 }, (_, i) => ({ name: `Agent ${i}`, phone: "(555) 555-0100" }))] },
      { title: "Moving companies", leads: [{ name: "Agent 0" }, { name: "Oak Movers", email: "hello@example.com", area: "Mesa" }] },
    ],
    ...over,
  });
  if (!r.ok) throw new Error("bad fixture");
  return r.pack;
}

describe("periodDays", () => {
  it("reads what packs say, and falls back to a week", () => {
    expect(["1 Week", "per week", "per 2 weeks", "10 days", "1 month", "remodel", null, "900 days"].map(periodDays)).toEqual([7, 7, 14, 10, 30, 7, 7, 7]);
  });
});

describe("packPackageRows", () => {
  it("folds one package at two lengths into two prices", () => {
    expect(packPackageRows(pack()).map((r) => [r.name, r.tote_count, r.pricing_tiers])).toEqual([
      ["Home", 30, [{ duration_days: 7, price_cents: 12900 }, { duration_days: 14, price_cents: 19900 }]],
      ["Studio", 15, [{ duration_days: 7, price_cents: 7900 }]],
    ]);
  });
  it("uses the sample packages the page showed when the pack has none", () => {
    expect(packPackageRows(pack({ packages: [] })).length).toBe(3);
  });
});

describe("packContacts", () => {
  // 2026-12-25 is a Friday
  const rows = packContacts(pack(), "2026-12-25");
  it("adds each partner once, reachable ones first", () => {
    expect(rows).toHaveLength(8);
    expect(rows[rows.length - 1].name).toBe("No Contact Realty");
    expect(rows.find((r) => r.name === "Oak Movers")).toMatchObject({ kind: "mover", stage: "lead", email: "hello@example.com" });
  });
  it("spreads follow-ups over weekdays", () => {
    expect(rows.filter((r) => r.next_follow_up === "2026-12-25")).toHaveLength(FOLLOW_UPS_PER_DAY);
    expect(rows.filter((r) => r.next_follow_up === "2026-12-28")).toHaveLength(3);
  });
});

it("groupKind maps pack groups to Sales kinds", () => {
  expect(["Listing agents", "Apartments", "Moving companies", "Self storage", "Campus housing", "Organizers"].map(groupKind)).toEqual(["realtor", "apartment", "mover", "storage", "school", "other"]);
});
