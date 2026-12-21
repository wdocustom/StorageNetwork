import { describe, expect, it } from "vitest";
import { outreachCounts, paragraphs, socialLink, storySlug, storyView, type SnapshotRow } from "./success-stories";
import type { PeriodNumbers, SnapshotMetrics } from "./business-snapshots";

const period = (p: Partial<PeriodNumbers> = {}): PeriodNumbers => ({
  visitors: 0, visitsBySource: {}, requests: 0, bookings: 0, bookedCents: 0, bookingsBySource: {},
  reviews: 0, avgRating: null, messages: 0, contactsAdded: 0, maxLeads: {}, maxContacted: 0, maxConverted: 0, ...p,
});
const metrics = (p: Partial<PeriodNumbers>, t: Partial<PeriodNumbers> = {}): SnapshotMetrics => ({ period: period(p), totals: { ...period(t), realtors: 0, partners: 0 } });
const noOutreach = outreachCounts([], []);

describe("storyView", () => {
  const snapshots: SnapshotRow[] = [
    { kind: "weekly", period_start: "2027-01-04", period_end: "2027-01-11", metrics: metrics({ bookings: 1, visitors: 20, bookedCents: 9000 }) },
    { kind: "signup", period_start: "2026-12-22", period_end: "2026-12-22", metrics: metrics({}, { bookings: 0 }) },
    { kind: "manual", period_start: "2026-12-21", period_end: "2026-12-21", metrics: { followers: 41, following: 29, posts: 16, note: "Day 14" } },
    { kind: "weekly", period_start: "2026-12-28", period_end: "2027-01-04", metrics: metrics({ bookings: 0, visitors: 8 }) },
    { kind: "manual", period_start: "2027-02-01", period_end: "2027-02-01", metrics: { followers: 180, posts: 60 } },
    { kind: "weekly", period_start: "2026-12-14", period_end: "2026-12-21", metrics: metrics({ bookings: 3 }) }, // before signup: left out
  ];
  const live = period({ bookings: 6, bookedCents: 54000, visitors: 310, reviews: 3, avgRating: 4.7, bookingsBySource: { direct: 2, realtor: 4 }, visitsBySource: { instagram: 200, google: 0 } });
  const v = storyView({ createdAt: "2026-12-22T15:00:00Z", snapshots, live, outreach: noOutreach, today: "2027-02-02" });

  it("starts at signup with the first social numbers as the before", () => {
    expect(v.startedOn).toBe("2026-12-22");
    expect(v.weeksIn).toBe(6);
    expect(v.before.social).toMatchObject({ followers: 41, posts: 16 });
    expect(v.before.bookings).toBe(0);
  });
  it("uses the latest social numbers and live totals for now", () => {
    expect(v.now.social).toMatchObject({ followers: 180, posts: 60 });
    expect(v.now.bookings).toBe(6);
    expect(v.now.bookedCents).toBe(54000);
  });
  it("lists weeks since signup in order", () => {
    expect(v.weeks.map((w) => [w.start, w.bookings])).toEqual([["2026-12-28", 0], ["2027-01-04", 1]]);
  });
  it("sorts sources and drops zeros", () => {
    expect(v.bookingSources).toEqual([{ source: "realtor", count: 4 }, { source: "direct", count: 2 }]);
    expect(v.visitSources).toEqual([{ source: "instagram", count: 200 }]);
  });
  it("has no 'now' social numbers with only one entry, and falls back to the account date", () => {
    const one = storyView({ createdAt: "2026-12-22T15:00:00Z", snapshots: [snapshots[2]], live: period(), outreach: noOutreach, today: "2026-12-23" });
    expect(one.before.social?.followers).toBe(41);
    expect(one.now.social).toBeNull();
    expect(one.startedOn).toBe("2026-12-22");
  });
});

describe("outreachCounts", () => {
  it("counts by kind, reached and partners, and MAX leads, without names", () => {
    const o = outreachCounts(
      [
        { kind: "realtor", stage: "lead" },
        { kind: "realtor", stage: "contacted" },
        { kind: "realtor", stage: "partner" },
        { kind: "mover", stage: "talking" },
      ],
      [
        { kind: "listing_agent", status: "contacted" },
        { kind: "listing_agent", status: "new" },
        { kind: "moving_post", status: "converted" },
      ]
    );
    expect(o.contacts.realtor).toEqual({ total: 3, reached: 2, partners: 1 });
    expect(o.contacts.mover).toEqual({ total: 1, reached: 1, partners: 0 });
    expect([o.maxAgentsFound, o.maxAgentsContacted, o.maxPostsFound, o.maxPostsAnswered]).toEqual([2, 1, 1, 1]);
  });
});

describe("helpers", () => {
  it("makes slugs", () => {
    expect(storySlug("Totes4U  NJ!")).toBe("totes4u-nj");
    expect(storySlug("--")).toBe("");
  });
  it("accepts only Instagram, Facebook and TikTok links", () => {
    expect(socialLink("https://www.instagram.com/werenttotes")?.platform).toBe("Instagram");
    expect(socialLink("https://facebook.com/x")?.platform).toBe("Facebook");
    expect(socialLink("javascript:alert(1)")).toBeNull();
    expect(socialLink("https://evil.com/instagram.com")).toBeNull();
  });
  it("splits paragraphs on blank lines", () => {
    expect(paragraphs("One.\n\n  Two.\nStill two.\n\n\n")).toEqual(["One.", "Two.\nStill two."]);
  });
});
