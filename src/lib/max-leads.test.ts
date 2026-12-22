import { describe, expect, it } from "vitest";
import {
  awaitingOutreach,
  agentDrafts,
  COMMENT_GUIDE,
  DM_ASK,
  noLinks,
  operatorMention,
  socialHandle,
  greetingName,
  agentFromFind,
  agentKey,
  canonicalPostUrl,
  cityKey,
  matchFind,
  postReply,
  sameAgent,
  scorePost,
  type RawFind,
  type ServiceArea,
} from "./max-leads";

const NOW = new Date("2026-12-20T12:00:00Z");
const post = (over: Partial<RawFind> = {}): RawFind => ({
  kind: "moving_post",
  source: "reddit",
  url: "https://www.reddit.com/r/Omaha/comments/abc123/where_to_get_moving_boxes/?utm_source=share",
  title: "Where can I get moving boxes?",
  body: "We're moving next month and need boxes. Any recommendations?",
  postedAt: "2026-12-20T08:00:00Z",
  city: "Omaha",
  state: "NE",
  ...over,
});
const listing = (over: Partial<RawFind> = {}): RawFind => ({
  kind: "listing_agent",
  source: "instagram",
  url: "https://www.instagram.com/p/XYZ/",
  postedAt: "2026-12-19T15:00:00Z",
  agentName: "Jamie Rivera",
  brokerage: "Prairie Realty",
  profileUrl: "https://www.instagram.com/jamierivera.realtor/",
  email: null,
  phone: "402-555-0100",
  address: "4821 Leavenworth St",
  city: "Omaha",
  state: "NE",
  zip: "68106",
  ...over,
});

describe("agents", () => {
  it("reads the agent from a listing find, and needs a name", () => {
    expect(agentFromFind(listing())).toEqual({
      name: "Jamie Rivera",
      email: null,
      phone: "402-555-0100",
      url: "https://instagram.com/jamierivera.realtor",
      brokerage: "Prairie Realty",
    });
    expect(agentFromFind(listing({ agentName: "  " }))).toBeNull();
    expect(agentFromFind(listing({ email: "not an email" }))?.email).toBeNull();
  });

  it("knows the same agent by email, profile, or name and brokerage", () => {
    const a = agentFromFind(listing())!;
    expect(agentKey(a)).toBe("profile:https://instagram.com/jamierivera.realtor");
    expect(sameAgent(a, agentFromFind(listing({ url: "https://www.instagram.com/p/OTHER/", profileUrl: "https://instagram.com/jamierivera.realtor" }))!)).toBe(true);
    expect(sameAgent(a, agentFromFind(listing({ profileUrl: "https://facebook.com/jamie.rivera.homes" }))!)).toBe(true);
    expect(sameAgent(a, agentFromFind(listing({ agentName: "Pat Lee", profileUrl: null }))!)).toBe(false);
    expect(sameAgent(agentFromFind(listing({ email: "a@x.com" }))!, agentFromFind(listing({ email: "b@x.com" }))!)).toBe(false);
  });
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
    expect(canonicalPostUrl("https://www.instagram.com/p/XYZ/?igsh=abc")).toBe("https://instagram.com/p/XYZ");
    expect(canonicalPostUrl("https://m.facebook.com/groups/1/permalink/2/?ref=share")).toBe("https://facebook.com/groups/1/permalink/2");
    expect(canonicalPostUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("matchFind", () => {
  const isZip = (z: string) => ["68105", "68106", "68022", "51501"].includes(z);
  const omaha: ServiceArea = { businessId: "omaha-biz", zips: new Set(["68105", "68106"]), cities: new Map([[cityKey("Omaha", "NE"), 2]]), homeCity: cityKey("Omaha", "NE") };
  const cb: ServiceArea = { businessId: "cb-biz", zips: new Set(["51501"]), cities: new Map([[cityKey("Council Bluffs", "IA"), 1]]), homeCity: cityKey("Council Bluffs", "IA") };

  it("routes a listing by its ZIP", () => {
    expect(matchFind(listing(), [cb, omaha], isZip)).toEqual({ businessId: "omaha-biz", zip: "68106", cityKey: "omaha|NE" });
  });
  it("routes a city post to the business covering that city", () => {
    expect(matchFind(post(), [cb, omaha], isZip)?.businessId).toBe("omaha-biz");
  });
  it("routes by a ZIP in the text", () => {
    expect(matchFind(post({ city: null, state: null, body: "Moving to 51501 next month, need boxes" }), [omaha, cb], isZip)?.businessId).toBe("cb-biz");
  });
  it("ignores a ZIP nobody covers, even in a covered city", () => {
    expect(matchFind(listing({ zip: "68022" }), [omaha, cb], isZip)).toBeNull();
    expect(matchFind(post({ body: "Moving to 68022 next week, need boxes" }), [omaha, cb], isZip)).toBeNull();
  });
  it("ignores a city nobody covers, or no place at all", () => {
    expect(matchFind(post({ city: "Lincoln", state: "NE" }), [omaha, cb], isZip)).toBeNull();
    expect(matchFind(post({ city: null, state: null }), [omaha, cb], isZip)).toBeNull();
  });
});

describe("drafts", () => {
  const base = {
    agentName: "Jamie Rivera",
    street: "123 Main St",
    city: "Omaha",
    businessName: "WDO Totes",
    phone: "402-555-0199",
    storefrontUrl: "https://wdo.storage-network.app",
    giftsUrl: "https://storage-network.app/realtors/join",
  };
  it("pitches closing gifts when the business delivers them", () => {
    const d = agentDrafts({ ...base, giftsOn: true });
    expect(d.subject).toBe("Congrats on 123 Main St");
    expect(d.email).toContain("Hi Jamie,");
    expect(d.email).toContain(base.giftsUrl); // the owner's email keeps its link
    expect(d.social).toContain("closing gifts their clients will actually use");
    expect(d.social).not.toMatch(/https?:/);
  });
  it("links the booking site otherwise, and works without an address", () => {
    const d = agentDrafts({ ...base, street: null, giftsOn: false });
    expect(d.subject).toBe("Congrats on the new listing");
    expect(d.email).toContain("Congrats on your new listing.");
    expect(d.email).toContain(base.storefrontUrl);
  });
  it("never says AI, in any draft", () => {
    const all = [
      ...Object.values(agentDrafts({ ...base, giftsOn: true })),
      ...Object.values(agentDrafts({ ...base, giftsOn: false })),
      postReply({ businessName: "WDO Totes", city: "Omaha", intents: ["free boxes"] }),
      postReply({ businessName: "WDO Totes", city: null, intents: [] }),
    ];
    for (const t of all) expect(t).not.toMatch(/\bAI\b|artificial intelligence/i);
  });
});

describe("comments for the business", () => {
  it("takes the handle from a profile link, never from a post or page id", () => {
    expect(socialHandle("https://www.instagram.com/wdocustom")).toBe("@wdocustom");
    expect(socialHandle("https://facebook.com/wdocustom/")).toBe("@wdocustom");
    expect(socialHandle("https://www.instagram.com/p/ABC/")).toBeNull();
    expect(socialHandle("https://www.facebook.com/profile.php?id=1")).toBeNull();
    expect(socialHandle(null)).toBeNull();
  });
  it("tags the handle on its own platform, names it elsewhere", () => {
    const op = { name: "WDO Custom", instagramUrl: "https://instagram.com/wdocustom", facebookUrl: "https://facebook.com/wdocustomfb" };
    expect(operatorMention(op, "instagram")).toBe("WDO Custom (@wdocustom)");
    expect(operatorMention(op, "facebook")).toBe("WDO Custom (@wdocustomfb)");
    expect(operatorMention(op, "reddit")).toBe("WDO Custom (@wdocustom on Instagram)");
    expect(operatorMention({ name: "WDO Custom" }, "instagram")).toBe("WDO Custom");
  });
  it("never puts a link in a comment, and always says who we are", () => {
    const r = postReply({ businessName: "WDO Totes", city: "Omaha", intents: [], mention: "WDO Totes (@wdototes)" });
    expect(r).toContain("WDO Totes (@wdototes) rents moving totes around Omaha");
    expect(r).toContain("Storage Network here");
    expect(r).toContain(DM_ASK);
    expect(noLinks("Book here: https://x.test/a and wdo.storage-network.app now")).not.toMatch(/https?:|x\.test|storage-network/);
  });
  it("gives the finder rules and templates with no links in them", () => {
    expect(JSON.stringify(COMMENT_GUIDE)).not.toMatch(/https?:|\.app\b/);
    expect(COMMENT_GUIDE.templates.some((t) => t.business.includes("closing gifts their clients will actually use"))).toBe(true);
  });
});

describe("greetingName", () => {
  it("greets a person by first name", () => {
    expect(greetingName("Dana Whitfield")).toBe("Dana");
    expect(greetingName("Rachel M.")).toBe("Rachel");
    expect(greetingName("Pat")).toBe("Pat");
  });
  it("greets a business or team by its full name", () => {
    expect(greetingName("The Key Group Omaha")).toBe("The Key Group Omaha");
    expect(greetingName("Steskal Team (liv.in.realestate)")).toBe("Steskal Team");
    expect(greetingName("Bee Organized Omaha")).toBe("Bee Organized Omaha");
    expect(greetingName("Omaha Moving Co")).toBe("Omaha Moving Co");
    expect(greetingName("Smart Move Organizing")).toBe("Smart Move Organizing");
    expect(greetingName("CRDN Midwest")).toBe("CRDN Midwest");
    expect(greetingName("Hanover Flats")).toBe("Hanover Flats");
    expect(greetingName("Jane Smith", { org: true })).toBe("Jane Smith");
  });
  it("greets nobody by name for a handle or nothing", () => {
    expect(greetingName("omaha_mover_22")).toBeNull();
    expect(greetingName("@totesomaha")).toBeNull();
    expect(greetingName("liv.in.realestate")).toBeNull();
    expect(greetingName("")).toBeNull();
    expect(greetingName(null)).toBeNull();
  });
  it("the agent email uses it", () => {
    const base = { street: "1 Main St", city: "Omaha", businessName: "WDO Totes", phone: null, storefrontUrl: "https://x.test", giftsOn: false, giftsUrl: "https://x.test/g" };
    expect(agentDrafts({ ...base, agentName: "The Key Group Omaha" }).email).toMatch(/^Hi The Key Group Omaha,/);
    expect(agentDrafts({ ...base, agentName: "kw_omaha" }).email).toMatch(/^Hi there,/);
  });
});

describe("awaitingOutreach", () => {
  const lead = { kind: "audience" as const, status: "new" as const, replied_at: null, agent_email: null };
  it("holds back a new lead until Storage Network has reached out", () => {
    expect(awaitingOutreach(lead)).toBe(true);
    expect(awaitingOutreach({ ...lead, kind: "moving_post" })).toBe(true);
    expect(awaitingOutreach({ ...lead, kind: "listing_agent" })).toBe(true);
  });
  it("shows it once we have, or when it's the business's to act on", () => {
    expect(awaitingOutreach({ ...lead, replied_at: "2026-12-22T19:00:00Z" })).toBe(false);
    expect(awaitingOutreach({ ...lead, status: "contacted" })).toBe(false);
    // a listing agent with an email: the business sends that email
    expect(awaitingOutreach({ ...lead, kind: "listing_agent", agent_email: "agent@example.com" })).toBe(false);
  });
});
