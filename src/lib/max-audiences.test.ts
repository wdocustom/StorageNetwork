import { describe, expect, it } from "vitest";
import { AUDIENCES, AUDIENCE_BY_KEY, POST_IDEAS, audienceDraft, ideasFor, ownAudienceDraft, inSeason } from "./max-audiences";
import { checkAudienceFind } from "./max-leads";

describe("audience catalog", () => {
  it("has unique keys and everything the finder needs", () => {
    expect(new Set(AUDIENCES.map((a) => a.key)).size).toBe(AUDIENCES.length);
    for (const a of AUDIENCES) {
      expect(a.lookFor.length, a.key).toBeGreaterThan(0);
      expect(a.where.length, a.key).toBeGreaterThan(0);
      expect(a.peakMonths.every((m) => m >= 1 && m <= 12), a.key).toBe(true);
      // Hooks are posted from the Storage Network account: never "we" as the business
      expect(a.hook, a.key).not.toMatch(/\bwe\b|\bour\b/i);
    }
    expect(new Set(POST_IDEAS.map((p) => p.key)).size).toBe(POST_IDEAS.length);
  });

  it("knows the season", () => {
    const college = AUDIENCE_BY_KEY.get("college_moves")!;
    expect(inSeason(college, 8)).toBe(true);
    expect(inSeason(college, 2)).toBe(false);
    expect(ideasFor(8).map((i) => i.key)).toContain("college_in");
  });

  it("drafts as Storage Network for the business, with no links, gently for hard moments", () => {
    const ctx = { businessName: "Omaha Totes", city: "Omaha", mention: "Omaha Totes (@omahatotes)" };
    const partner = audienceDraft(AUDIENCE_BY_KEY.get("property_managers")!, { ...ctx, name: "Pat Jones" });
    expect(partner).toMatch(/^Hi Pat! I'm with Storage Network. We work with Omaha Totes \(@omahatotes\)/);
    expect(partner).toContain("reply here and we'll set it up with them");
    expect(audienceDraft(AUDIENCE_BY_KEY.get("renovating")!, ctx)).toContain("Send us a message");
    for (const a of AUDIENCES) expect(audienceDraft(a, ctx)).not.toMatch(/https?:/);
    // Storage Network talks about the business, never as it
    for (const a of AUDIENCES) expect(audienceDraft(a, ctx)).not.toMatch(/\bwe (rent|drop|can drop|pick)\b/i);
    expect(partner).toContain("They'd love to be a move-in resource");
    const grief = audienceDraft(AUDIENCE_BY_KEY.get("estate_clearing")!, ctx);
    expect(grief).toMatch(/^So sorry/);
    expect(grief).not.toContain("No pressure");
  });
  it("gives every partner a line about the business, and the owner their own voice", () => {
    for (const a of AUDIENCES.filter((x) => x.group === "partner")) expect(a.pitch, a.key).toMatch(/\b(they|They)\b/);
    const own = ownAudienceDraft(AUDIENCE_BY_KEY.get("property_managers")!, { businessName: "Omaha Totes", city: "Omaha", name: "Hanover Flats", org: true });
    expect(own).toMatch(/^Hi Hanover Flats! I'm with Omaha Totes, a local moving tote rental in Omaha. We rent moving totes/);
    expect(own).not.toContain("Storage Network");
    for (const a of AUDIENCES) expect(ownAudienceDraft(a, { businessName: "Omaha Totes", city: "Omaha" })).not.toMatch(/https?:/);
  });
});

describe("checkAudienceFind", () => {
  const catalog = new Map(AUDIENCES.map((a) => [a.key, { group: a.group, approach: a.approach }]));
  const NOW = new Date("2026-12-20T12:00:00Z");
  const f = { audience: "renovating", approach: null, title: "Kitchen reno", body: "Need to clear the kitchen", postedAt: "2026-12-18T00:00:00Z", orgName: null };
  it("takes the audience's approach unless told otherwise", () => {
    expect(checkAudienceFind(f, catalog, NOW)).toEqual({ ok: true, approach: "reply" });
    expect(checkAudienceFind({ ...f, approach: "dm" }, catalog, NOW)).toEqual({ ok: true, approach: "dm" });
  });
  it("skips ads and stale posts", () => {
    expect(checkAudienceFind({ ...f, body: "Check https://a.test and https://b.test" }, catalog, NOW)).toMatchObject({ ok: false });
    expect(checkAudienceFind({ ...f, postedAt: "2026-11-01T00:00:00Z" }, catalog, NOW)).toEqual({ ok: false, reason: "stale" });
  });
});
