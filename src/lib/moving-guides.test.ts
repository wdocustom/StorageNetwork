import { describe, expect, it } from "vitest";
import {
  checkDraft,
  fillTokens,
  pickPackage,
  planGuides,
  planMarkets,
  shingles,
  stableHash,
  toteEstimate,
  upcomingSeason,
  type CoveredCity,
  type GuideDraft,
} from "./moving-guides";

const city = (slug: string, name: string, lat: number, lng: number, coveredZips: number, extra: Partial<CoveredCity> = {}): CoveredCity => ({
  slug,
  city: name,
  stateCode: "NE",
  lat,
  lng,
  coveredZips,
  totalZips: coveredZips,
  businesses: ["wdo"],
  home: false,
  ...extra,
});

const OMAHA = city("omaha-ne", "Omaha", 41.26, -95.94, 40, { home: true });
const BELLEVUE = city("bellevue-ne", "Bellevue", 41.15, -95.91, 2); // ~8 mi from Omaha: joins it
const COUNCIL = city("council-bluffs-ia", "Council Bluffs", 41.26, -95.86, 3, { stateCode: "IA" }); // close, but big enough for its own
const LINCOLN = city("lincoln-ne", "Lincoln", 40.81, -96.68, 20);
const WAHOO = city("wahoo-ne", "Wahoo", 41.21, -96.62, 1); // one ZIP: joins a hub
const FAR = city("far-ne", "Faraway", 42.9, -100.5, 1); // one ZIP, no hub near: dropped

describe("planMarkets", () => {
  const markets = planMarkets([WAHOO, FAR, BELLEVUE, LINCOLN, OMAHA, COUNCIL]);

  it("makes hubs of home cities and multi-ZIP cities, spaced apart unless 3+ ZIPs", () => {
    expect(markets.map((m) => m.slug).sort()).toEqual(["council-bluffs-ia", "lincoln-ne", "omaha-ne"]);
  });

  it("folds small and close towns into the nearest hub", () => {
    const omaha = markets.find((m) => m.slug === "omaha-ne")!;
    const lincoln = markets.find((m) => m.slug === "lincoln-ne")!;
    expect(omaha.covers).toContain("bellevue-ne");
    expect([...omaha.covers, ...lincoln.covers]).toContain("wahoo-ne");
    expect(markets.flatMap((m) => m.covers)).not.toContain("far-ne");
    expect(omaha.covers[0]).toBe("omaha-ne");
  });
});

describe("planGuides", () => {
  const markets = planMarkets([OMAHA, LINCOLN, BELLEVUE]);
  const plans = planGuides(markets, new Date("2026-12-18T00:00:00Z"));

  it("writes every market's main guide before anyone's second topic", () => {
    const firstNonPillar = plans.findIndex((p) => p.kind !== "pillar");
    expect(plans.slice(0, firstNonPillar).every((p) => p.kind === "pillar")).toBe(true);
    expect(firstNonPillar).toBe(markets.length);
  });

  it("plans the upcoming season and routes between markets sharing a business", () => {
    expect(plans.some((p) => p.slug === "moving-in-winter")).toBe(true);
    expect(plans.some((p) => p.market === "omaha-ne" && p.slug === "moving-to-lincoln-ne" && p.destination === "lincoln-ne")).toBe(true);
  });

  it("has unique addresses", () => {
    const keys = plans.map((p) => `${p.market}/${p.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("upcomingSeason", () => {
  it("looks three weeks ahead", () => {
    expect(upcomingSeason(new Date("2026-02-20T00:00:00Z"))).toBe("spring");
    expect(upcomingSeason(new Date("2026-07-01T00:00:00Z"))).toBe("summer");
    expect(upcomingSeason(new Date("2026-11-20T00:00:00Z"))).toBe("winter");
  });
});

describe("tote estimate and package pick", () => {
  it("adds the extras", () => {
    expect(toteEstimate("2br")).toBe(30);
    expect(toteEstimate("2br", { garage: true, heavy: true })).toBe(45);
  });
  it("picks the smallest package that fits, else the biggest", () => {
    const pkgs = [{ name: "Large", toteCount: 50 }, { name: "Studio", toteCount: 15 }, { name: "Home", toteCount: 30 }];
    expect(pickPackage(pkgs, 20)?.name).toBe("Home");
    expect(pickPackage(pkgs, 90)?.name).toBe("Large");
    expect(pickPackage([], 10)).toBeNull();
  });
});

describe("tokens", () => {
  it("fills known tokens and drops unknown ones", () => {
    expect(fillTokens("Totes in {{city}} from {{ from_price }} with {{operator}}{{bogus}}.", { city: "Omaha", from_price: "$79", operator: "WDO" })).toBe(
      "Totes in Omaha from $79 with WDO.",
    );
  });
});

const para = (topic: string, i: number) =>
  `Renting totes in Omaha for your ${topic} move means the crates show up at your door before packing day number ${i} and leave after you unpack. You pack straight into sturdy lidded bins that stack on a dolly without crushing, ${topic} step ${i} keeps the kitchen together, and nothing needs tape or assembly. Plan the drop-off a few days before the truck so each room gets packed in order and labeled clearly.`;

function draft(over: Partial<GuideDraft> = {}, topic = "spring"): GuideDraft {
  return {
    title: "Renting moving totes in Omaha: what to expect",
    metaDescription: "How tote rental works in Omaha: delivery, packing, pickup and how to choose the right package for your home, starting at {{from_price}}.",
    intro: "Rental totes make an Omaha move faster and cleaner than boxes.",
    sections: Array.from({ length: 5 }, (_, s) => ({ heading: `Part ${s + 1} of the ${topic} plan`, paragraphs: [para(topic, s * 3), para(topic, s * 3 + 1), para(topic, s * 3 + 2)], bullets: s === 0 ? ["Book ahead"] : [] })),
    faq: [
      { q: "How early should I book?", a: "A week or two ahead in Omaha." },
      { q: "Are totes cleaned?", a: "Yes, between every rental." },
      { q: "Do I need tape?", a: "No, the lids close." },
    ],
    ...over,
  };
}

describe("checkDraft", () => {
  const ctx = { city: "Omaha", allowedNames: ["WDO Custom Tote Rentals"] };

  it("passes a clean draft", () => {
    const r = checkDraft(draft(), ctx);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("rejects prices written in prose, links, phones and unknown tokens", () => {
    const d = draft({ intro: "Totes cost $79 in Omaha. Call 402-555-1234 or visit www.example.com. {{discount}}" });
    const r = checkDraft(d, ctx);
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual(expect.arrayContaining(["price written in prose", "link in prose", "phone number", "unknown token {{discount}}"]));
  });

  it("rejects businesses that aren't in the facts, and filler", () => {
    const d = draft({ intro: "Unlike Acme Moving Company, this bustling Omaha service is great." });
    const r = checkDraft(d, ctx);
    expect(r.issues.some((i) => i.startsWith("unknown business"))).toBe(true);
    expect(r.issues).toContain('filler: "bustling"');
    expect(checkDraft(draft({ intro: "WDO Custom Tote Rentals delivers in Omaha." }), ctx).issues).toEqual([]);
  });

  it("rejects short drafts and drafts without the city", () => {
    const r = checkDraft(draft({ sections: draft().sections.slice(0, 1) }), ctx);
    expect(r.issues.some((i) => i.startsWith("too short"))).toBe(true);
    expect(checkDraft(draft(), { ...ctx, city: "Lincoln" }).issues).toContain("city not in title");
  });

  it("rejects a near-copy of a sibling guide", () => {
    const sibling = shingles([draft().intro, ...draft().sections.flatMap((s) => s.paragraphs)].join(" "));
    expect(checkDraft(draft(), { ...ctx, siblings: [sibling] }).issues.some((i) => i.startsWith("near-duplicate"))).toBe(true);
  });
});

describe("stableHash", () => {
  it("ignores key order", () => {
    expect(stableHash({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(stableHash({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });
});
