import { describe, expect, it } from "vitest";
import {
  agentDrafts,
  canonicalPostUrl,
  cityKey,
  matchPost,
  pickAgentLeads,
  postReply,
  scorePost,
  type RawListing,
  type RawPost,
  type ServiceArea,
} from "./max-leads";

const listing = (over: Partial<RawListing> = {}): RawListing => ({
  id: "L1",
  address: "123 Main St, Omaha, NE 68105",
  city: "Omaha",
  state: "NE",
  zip: "68105",
  listedOn: "2026-12-18",
  agent: { name: "Jamie Rivera", email: "Jamie@Brokerage.com", phone: "402-555-0100" },
  office: { name: "Prairie Realty" },
  ...over,
});

const covered = new Set(["68105", "68106"]);

describe("pickAgentLeads", () => {
  it("ignores listings outside the business's ZIPs", () => {
    const r = pickAgentLeads([listing({ id: "far", zip: "68022" }), listing({ id: "in" })], covered, new Set(), 10);
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].listings.map((l) => l.id)).toEqual(["in"]);
    expect(r.skipped.outsideArea).toBe(1);
  });

  it("makes one lead per agent, however many listings, newest first", () => {
    const r = pickAgentLeads(
      [listing({ id: "a", listedOn: "2026-12-10" }), listing({ id: "b", listedOn: "2026-12-19", agent: { name: "Jamie Rivera", email: "jamie@brokerage.com" } })],
      covered,
      new Set(),
      10
    );
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].listings.map((l) => l.id)).toEqual(["b", "a"]);
    expect(r.leads[0].key).toBe("email:jamie@brokerage.com");
  });

  it("skips an agent seen within the cooldown", () => {
    const r = pickAgentLeads([listing()], covered, new Set(["email:jamie@brokerage.com"]), 10);
    expect(r.leads).toHaveLength(0);
    expect(r.skipped.cooldown).toBe(1);
  });

  it("keys agents without email by name and brokerage", () => {
    const r = pickAgentLeads([listing({ agent: { name: "Pat  Lee", phone: "402-555-0101" }, office: { name: "Big Sky, LLC" } })], covered, new Set(["name:pat lee|big sky llc"]), 10);
    expect(r.skipped.cooldown).toBe(1);
  });

  it("drops agents with no way to reach them, and stops at the cap", () => {
    const r = pickAgentLeads(
      [
        listing({ id: "x", agent: { name: "No Contact" }, office: null }),
        listing({ id: "1", agent: { name: "A One", email: "a@x.com" } }),
        listing({ id: "2", agent: { name: "B Two", email: "b@x.com" } }),
        listing({ id: "3", agent: { name: "C Three", email: "c@x.com" } }),
      ],
      covered,
      new Set(),
      2
    );
    expect(r.skipped.noContact).toBe(1);
    expect(r.leads).toHaveLength(2);
    expect(r.skipped.overCap).toBe(1);
  });
});

const NOW = new Date("2026-12-20T12:00:00Z");
const post = (over: Partial<RawPost> = {}): RawPost => ({
  source: "reddit",
  url: "https://www.reddit.com/r/Omaha/comments/abc123/where_to_get_moving_boxes/?utm_source=share",
  title: "Where can I get moving boxes?",
  body: "We're moving next month and need boxes. Any recommendations?",
  postedAt: "2026-12-20T08:00:00Z",
  city: "Omaha",
  state: "NE",
  ...over,
});

describe("scorePost", () => {
  it("qualifies someone asking for boxes", () => {
    const s = scorePost(post(), NOW);
    expect(s.qualified).toBe(true);
    expect(s.intents).toContain("moving boxes");
  });

  it("ignores posts older than 7 days", () => {
    expect(scorePost(post({ postedAt: "2026-12-10T08:00:00Z" }), NOW).reason).toBe("stale");
  });

  it("ignores ads and people giving boxes away", () => {
    expect(scorePost(post({ title: "Moving boxes for sale", body: "Call us today for moving boxes" }), NOW).reason).toBe("ad_or_offer");
    expect(scorePost(post({ title: "Giving away moving boxes", body: "Curb alert, free boxes" }), NOW).reason).toBe("ad_or_offer");
  });

  it("ignores posts with no moving intent", () => {
    expect(scorePost(post({ title: "Best tacos?", body: "Where should we eat?" }), NOW).reason).toBe("no_intent");
  });
});

describe("canonicalPostUrl", () => {
  it("drops tracking and host variants", () => {
    expect(canonicalPostUrl("https://old.reddit.com/r/Omaha/comments/abc123/x/?utm_source=share")).toBe("https://reddit.com/r/Omaha/comments/abc123/x");
    expect(canonicalPostUrl("https://www.reddit.com/r/Omaha/comments/abc123/x/")).toBe("https://reddit.com/r/Omaha/comments/abc123/x");
    expect(canonicalPostUrl("https://www.facebook.com/groups/1/permalink/2/?ref=share")).toBe("https://facebook.com/groups/1/permalink/2");
    expect(canonicalPostUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("matchPost", () => {
  const isZip = (z: string) => ["68105", "68106", "68022", "51501"].includes(z);
  const omaha: ServiceArea = { businessId: "omaha-biz", zips: new Set(["68105", "68106"]), cities: new Map([[cityKey("Omaha", "NE"), 2]]), homeCity: cityKey("Omaha", "NE") };
  const cb: ServiceArea = { businessId: "cb-biz", zips: new Set(["51501"]), cities: new Map([[cityKey("Council Bluffs", "IA"), 1]]), homeCity: cityKey("Council Bluffs", "IA") };

  it("routes a city post to the business covering that city", () => {
    expect(matchPost(post(), [cb, omaha], isZip)?.businessId).toBe("omaha-biz");
  });

  it("routes by a ZIP in the text", () => {
    const m = matchPost(post({ city: null, state: null, body: "Moving to 51501 next month, need boxes" }), [omaha, cb], isZip);
    expect(m).toEqual({ businessId: "cb-biz", zip: "51501", cityKey: null });
  });

  it("ignores a post naming a ZIP nobody covers, even in a covered city", () => {
    expect(matchPost(post({ body: "Moving to 68022 next week, need boxes" }), [omaha, cb], isZip)).toBeNull();
  });

  it("ignores a post from a city nobody covers", () => {
    expect(matchPost(post({ city: "Lincoln", state: "NE" }), [omaha, cb], isZip)).toBeNull();
  });
});

describe("drafts", () => {
  const base = {
    agentName: "Jamie Rivera",
    street: "123 Main St",
    city: "Omaha",
    listingCount: 1,
    businessName: "WDO Totes",
    phone: "402-555-0199",
    storefrontUrl: "https://wdo.storage-network.app",
    giftsUrl: "https://storage-network.app/realtors/join",
  };
  it("pitches closing gifts when the business delivers them", () => {
    const d = agentDrafts({ ...base, giftsOn: true });
    expect(d.subject).toBe("Congrats on 123 Main St");
    expect(d.email).toContain("Hi Jamie,");
    expect(d.email).toContain(base.giftsUrl);
    expect(d.social).toContain(base.giftsUrl);
  });
  it("links the booking site otherwise", () => {
    const d = agentDrafts({ ...base, giftsOn: false, listingCount: 3 });
    expect(d.email).toContain(base.storefrontUrl);
    expect(d.email).toContain("your other 2 new listings");
  });
  it("never says AI, in any draft", () => {
    const all = [
      ...Object.values(agentDrafts({ ...base, giftsOn: true })),
      ...Object.values(agentDrafts({ ...base, giftsOn: false })),
      postReply({ businessName: "WDO Totes", city: "Omaha", bookUrl: base.storefrontUrl, intents: ["free boxes"] }),
      postReply({ businessName: "WDO Totes", city: null, bookUrl: base.storefrontUrl, intents: [] }),
    ];
    for (const t of all) expect(t).not.toMatch(/\bAI\b|artificial intelligence/i);
  });
});
