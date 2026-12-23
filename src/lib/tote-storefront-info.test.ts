import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "./tote-agreement";
import { defaultFaqs, normalizeFaqs, socialUrl, storefrontFaqs } from "./tote-storefront-info";

describe("social links", () => {
  it("turns handles and bare links into full URLs", () => {
    expect(socialUrl("instagram", "@totes_omaha")).toBe("https://www.instagram.com/totes_omaha");
    expect(socialUrl("instagram", "instagram.com/totes_omaha")).toBe("https://instagram.com/totes_omaha");
    expect(socialUrl("facebook", "https://www.facebook.com/totesomaha")).toBe("https://www.facebook.com/totesomaha");
    expect(socialUrl("google", "g.page/r/abc123")).toBe("https://g.page/r/abc123");
    expect(socialUrl("google", "https://maps.app.goo.gl/xyz")).toBe("https://maps.app.goo.gl/xyz");
    expect(socialUrl("instagram", "  ")).toBe("");
  });
  it("refuses links to other sites", () => {
    expect(socialUrl("instagram", "https://evil.example/instagram.com")).toBeNull();
    expect(socialUrl("google", "https://google.evil.com/maps")).toBeNull();
    expect(socialUrl("facebook", "javascript:alert(1)")).toBeNull();
    expect(socialUrl("google", "https://www.google.co.uk/maps/place/x")).toBe("https://www.google.co.uk/maps/place/x");
  });
});

describe("FAQ", () => {
  it("answers from the business's own terms", () => {
    const faqs = defaultFaqs({ ...DEFAULT_TERMS, extra_week_cents: 3900, full_refund_hours: 72 }, { minNoticeDays: 2, servesZips: true, paysOnline: false });
    const text = JSON.stringify(faqs);
    expect(text).toContain("$39");
    expect(text).toContain("3 days or more before delivery");
    expect(text).toContain("at least 2 days ahead");
    expect(text).not.toContain("When do I pay");
  });
  it("puts the business's questions first, without repeating ours", () => {
    const own = [{ q: "How far ahead should I book?", a: "A week." }];
    const all = storefrontFaqs(own, defaultFaqs(DEFAULT_TERMS, { minNoticeDays: 1, servesZips: false, paysOnline: true }));
    expect(all[0].a).toBe("A week.");
    expect(all.filter((f) => f.q === "How far ahead should I book?")).toHaveLength(1);
    expect(storefrontFaqs(own, null)).toEqual(own);
  });
  it("leaves out ours when they answer the same topic in their own words", () => {
    const own = [
      { q: "How long do I get the totes?", a: "1 week." },
      { q: "How far do you deliver?", a: "50 miles." },
      { q: "What if a tote gets lost or damaged?", a: "$30." },
    ];
    const qs = storefrontFaqs(own, defaultFaqs(DEFAULT_TERMS, { minNoticeDays: 2, servesZips: true, paysOnline: false })).map((f) => f.q);
    expect(qs).not.toContain("Do you deliver to my area?");
    expect(qs).not.toContain("What if a tote gets damaged or lost?");
    expect(qs).toContain("What if I need them longer?");
    expect(qs).toContain("How far ahead should I book?");
    expect(qs).toContain("Can I cancel or change my dates?");
  });
  it("needs an answer for each question, and drops empty rows", () => {
    expect(normalizeFaqs([{ q: "Q?", a: "" }]).ok).toBe(false);
    expect(normalizeFaqs([{ q: " ", a: " " }, { q: " Q? ", a: "A" }])).toEqual({ ok: true, faqs: [{ q: "Q?", a: "A" }] });
  });
});

describe("FAQ with a lid fee and an advance rate", () => {
  it("says both rates and the lid fee", () => {
    const faqs = defaultFaqs({ ...DEFAULT_TERMS, extra_week_cents: 2500, extra_week_advance_cents: 1500, lid_cents: 1200 }, { minNoticeDays: 1, servesZips: false, delivery: null, paysOnline: false } as never);
    const all = faqs.map((f) => f.a).join(" ");
    expect(all).toContain("$15 when you set it up before your pickup date, or $25");
    expect(all).toContain("A lost or broken lid is $12. You have");
  });
});
