import { describe, expect, it } from "vitest";
import * as P from "./marketing-playbook";

const installer: P.Installer = {
  name: "Acme Garage Storage",
  firstName: "Sam",
  city: "Omaha",
  state: "NE",
  link: "https://storage-network.app/i/acme",
  areas: ["Omaha, NE", "Bellevue, NE", "Papillion, NE"],
};
const bare: P.Installer = { name: "me", firstName: null, city: null, state: null, link: "https://storage-network.app/i/x", areas: [] };

describe("readPlaybook", () => {
  it("keeps only known ids and valid links", () => {
    expect(P.readPlaybook({ done: ["nextdoor", "nope", "nextdoor", 3], googleReviewUrl: "javascript:alert(1)" })).toEqual({
      done: ["nextdoor"],
      googleReviewUrl: null,
    });
    expect(P.readPlaybook({ googleReviewUrl: "https://g.page/r/abc/review" }).googleReviewUrl).toBe("https://g.page/r/abc/review");
  });
  it("tolerates junk", () => {
    for (const raw of [null, undefined, "x", [], 5]) expect(P.readPlaybook(raw)).toEqual({ done: [], googleReviewUrl: null });
  });
});

describe("isReviewUrl", () => {
  it("accepts Google review hosts over https", () => {
    expect(P.isReviewUrl("https://g.page/r/abc/review")).toBe(true);
    expect(P.isReviewUrl("https://search.google.com/local/writereview?placeid=x")).toBe(true);
    expect(P.isReviewUrl("https://maps.app.goo.gl/abc")).toBe(true);
  });
  it("rejects everything else", () => {
    expect(P.isReviewUrl("http://g.page/r/abc")).toBe(false);
    expect(P.isReviewUrl("https://evilgoogle.com/x")).toBe(false);
    expect(P.isReviewUrl("https://google.com.evil.io/x")).toBe(false);
    expect(P.isReviewUrl("not a url")).toBe(false);
    expect(P.isReviewUrl(`https://g.page/${"a".repeat(600)}`)).toBe(false);
  });
});

describe("seasonFor", () => {
  it("covers every month", () => {
    for (let m = 0; m < 12; m++) expect(P.SEASONS.filter((s) => s.months.includes(m))).toHaveLength(1);
  });
  it("picks the right season", () => {
    expect(P.seasonFor(new Date(2026, 3, 10)).id).toBe("spring");
    expect(P.seasonFor(new Date(2026, 11, 20)).id).toBe("holiday");
    expect(P.seasonFor(new Date(2027, 0, 5)).id).toBe("new-year");
  });
});

describe("copy", () => {
  const texts = (i: P.Installer) => [
    P.comparisonText(i),
    P.cheaperReply(i),
    P.marketplaceListing(i),
    ...P.googleProfileCopy(i).map((b) => b.text),
    P.reviewRequest(i, "https://g.page/r/abc/review"),
    P.reviewRequest(i, null),
    P.referralAsk(i),
    P.nextdoorPost(i),
    P.nextdoorReply(i),
    P.nextdoorRecommendAsk(i),
    P.partnerPitch(i),
    P.yardSign(i),
    P.doorHanger(i),
    P.truckMagnet(i),
    ...P.videoHooks(i),
    P.videoCaption(i),
    ...P.groupPostAngles(i).map((b) => b.text),
  ];

  it("is ready to paste: no placeholders, prices, or wrong product words", () => {
    for (const i of [installer, bare]) {
      for (const t of texts(i)) {
        expect(t).not.toMatch(/\[|\]|\{|\}|undefined|null/);
        expect(t).not.toMatch(/\$\d/);
        expect(t.toLowerCase()).not.toMatch(/sliding|drawer|warranty/);
      }
    }
  });

  it("has five video hooks and caps Google service areas at 20", () => {
    expect(P.videoHooks(installer)).toHaveLength(5);
    const many = { ...installer, areas: Array.from({ length: 30 }, (_, k) => `Town ${k}, NE`) };
    expect(P.googleProfileCopy(many)[1].text.split("\n").filter(Boolean).length).toBeLessThanOrEqual(20);
  });

  it("puts the booking link where customers act", () => {
    expect(P.cheaperReply(installer)).toContain(installer.link);
    expect(P.nextdoorReply(installer)).toContain(installer.link);
  });
});
