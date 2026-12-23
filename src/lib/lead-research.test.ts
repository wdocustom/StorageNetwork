import { describe, expect, it } from "vitest";
import {
  dedupeByHost,
  emailOnPage,
  groundingUrl,
  hostOf,
  instagramOnPage,
  isDirectory,
  isGroundingRedirect,
  pageMatches,
  parseModelJson,
  phoneOnPage,
  priceCents,
  rawLeads,
  slugIdea,
  stateOf,
  themeColor,
} from "./lead-research";

describe("lead research", () => {
  it("reads JSON wrapped in fences or prose", () => {
    expect(parseModelJson('```json\n[{"name":"A"}]\n```', "array")).toEqual([{ name: "A" }]);
    expect(parseModelJson('Here you go: {"area":"Phoenix"} hope that helps', "object")).toEqual({ area: "Phoenix" });
    expect(parseModelJson("no json here", "array")).toBeNull();
  });

  it("keeps leads with a name and a website, adding https", () => {
    const leads = rawLeads([
      { name: "Valley Organizing", url: "valleyorganizing.com", city: "Phoenix", phone: "", email: "N/A", note: "Packing" },
      { name: "", url: "https://x.com" },
      { name: "No site", url: "" },
    ]);
    expect(leads).toEqual([{ name: "Valley Organizing", url: "https://valleyorganizing.com", city: "Phoenix", phone: null, email: null, note: "Packing" }]);
  });

  it("knows directories and Google's grounding links", () => {
    expect(isDirectory("homelight.com")).toBe(true);
    expect(isDirectory("zillow.com")).toBe(true);
    expect(isDirectory("frontiermovers.com")).toBe(false);
    expect(hostOf("https://www.Example.com/a")).toBe("example.com");
    const g = "https://www.vertexaisearch.cloud.google.com/grounding-api-redirect/AUZ";
    expect(isGroundingRedirect(g)).toBe(true);
    expect(groundingUrl(g)).toBe("https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZ");
  });

  it("keeps a phone or email only when it's on their page", () => {
    const page = "Call us at (480) 930-4397 or write hello@valleyorganizing.com";
    expect(phoneOnPage("480-930-4397", page)).toBe(true);
    expect(phoneOnPage("(858) 442-1842", page)).toBe(false);
    expect(emailOnPage("Hello@ValleyOrganizing.com", page)).toBe(true);
    expect(emailOnPage("info@valleyorganizing.com", page)).toBe(false);
  });

  it("checks the page is theirs and local", () => {
    const page = "The Fix by Kara | Professional organizing in Geneva, St. Charles and Batavia. Geneva, IL 60134";
    expect(pageMatches(page, { name: "The Fix by Kara", city: "Geneva" }, "Fox Valley, Illinois")).toBe(true);
    expect(pageMatches("Domain for sale", { name: "The Fix by Kara", city: "Geneva" }, "Fox Valley, Illinois")).toBe(false);
    expect(pageMatches("Precisely Practical, Batavia, IL 60510", { name: "Precisely Practical LLC", city: "Aurora" }, "Gilberts, Illinois")).toBe(true);
    expect(pageMatches("Valley Organizing serves Phoenix and Scottsdale", { name: "Valley Organizing", city: null }, "Phoenix Valley, Arizona")).toBe(true);
    // the right name, the wrong state: the city the model gave doesn't count
    expect(pageMatches("Landmark Properties, Athens, GA 30601", { name: "Landmark Properties", city: "Athens" }, "Phoenix Valley, Arizona")).toBe(false);
  });

  it("reads the state in an area", () => {
    expect(stateOf("Phoenix Valley, Arizona")).toEqual({ name: "arizona", abbr: "az" });
    expect(stateOf("Gilberts, IL")).toEqual({ name: "illinois", abbr: "il" });
    expect(stateOf("Kansas City, Missouri")).toEqual({ name: "missouri", abbr: "mo" });
    expect(stateOf("West Virginia")).toEqual({ name: "west virginia", abbr: "wv" });
    expect(stateOf("Fox Valley")).toBeNull();
  });

  it("finds a profile on Instagram, not a post", () => {
    expect(instagramOnPage('<a href="https://www.instagram.com/p/abc/">x</a><a href="https://instagram.com/valleyorganizingaz/">ig</a>')).toBe(
      "https://www.instagram.com/valleyorganizingaz/",
    );
    expect(instagramOnPage("no links")).toBeNull();
  });

  it("uses a theme color that isn't near white or black", () => {
    expect(themeColor('<meta name="theme-color" content="#e8649a">')).toBe("#E8649A");
    expect(themeColor('<meta name="theme-color" content="#ffffff">')).toBeNull();
  });

  it("keeps one lead per website across groups, never the business itself", () => {
    const g = dedupeByHost(
      [
        [{ url: "https://a.com" }, { url: "https://www.b.com/x" }, { url: "https://own.com" }],
        [{ url: "https://b.com" }, { url: "https://c.com" }],
      ],
      "own.com",
    );
    expect(g.map((x) => x.map((l) => hostOf(l.url)))).toEqual([["a.com", "b.com"], ["c.com"]]);
  });

  it("reads prices and suggests a subdomain", () => {
    expect(priceCents("$149")).toBe(14900);
    expect(priceCents("1,249.50")).toBe(124950);
    expect(priceCents("call")).toBeNull();
    expect(slugIdea("Pretty Packed | Moving Totes AZ")).toBe("prettypacked");
  });
});

describe("snapshotFacts", () => {
  it("keeps what an Instagram screenshot shows and drops link-in-bio sites", async () => {
    const { snapshotFacts } = await import("./lead-research");
    const f = snapshotFacts({
      name: "Desert Tote Co",
      website: "linktr.ee/deserttote",
      area: "Mesa, AZ",
      instagram: "@deserttote.co",
      phone: "(480) 555-0142",
      color: "#e8649a",
      packages: [{ name: "Studio", totes: 15, price: "$79", period: "1 week" }, { name: "Bad", totes: 0, price: "$1" }],
      highlights: ["Your Studio pack fits apartment movers."],
    });
    expect(f).toMatchObject({ name: "Desert Tote Co", website: null, area: "Mesa, AZ", instagram: "deserttote.co", color: "#E8649A" });
    expect(f?.packages).toHaveLength(1);
    expect(f?.phone).toBe("(480) 555-0142");
  });

  it("turns a domain into their website and needs a name", async () => {
    const { snapshotFacts } = await import("./lead-research");
    expect(snapshotFacts({ name: "Tote Bros", website: "www.totebros.com/book" })?.website).toBe("https://totebros.com/");
    expect(snapshotFacts({ name: "", website: "totebros.com" })).toBeNull();
    expect(snapshotFacts({ name: "X", website: "facebook.com/x", phone: "555" })).toMatchObject({ website: null, phone: null });
  });
});
