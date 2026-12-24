import { describe, expect, it } from "vitest";
import { detailsPrompt, EMPTY_DETAILS, fillPatch, logoCandidates, mergeDetails, missingFromProfile, needsRead, pagesToRead, pageText, priceOnPage, readDetails, recommendPlan, reportedDetails, scriptsToRead, scriptText, startingZip } from "./pack-details";
import { slimHtml } from "./lead-research";
import { detailGaps, readPrefilled } from "./pack-prefilled";

const html = `<html><head><style>.a{color:red}</style><script>var phone="(555) 555-9999"</script></head><body>
<img src="/img/hero.jpg" alt="Truck"><img class="site-logo" src="//cdn.example.com/logo.png?v=1&amp;w=200">
<nav><a href="/pricing">Pricing</a><a href="/blog/post">Blog</a><a href="/faqs">FAQs</a><a href="https://other.example/pricing">Partner prices</a><a href="/contact-us#form">Contact</a></nav>
<h1>Skip the boxes. Rent the totes.</h1>
<p>Request a quote and we&#39;ll text you back.</p>
<div>Two Bedroom</div><div>30 totes and 2 dollies</div><div>$129</div>
<p>Extra week is $25. Lost totes are $20 each.</p>
<p>Please book at least three days ahead. We deliver within 40 miles of Mesa. Closed Sundays.</p>
<h3>Are the totes clean?</h3><p>Yes, every tote is washed and sanitized between rentals.</p>
<footer>Sample Tote Co LLC, 1 Main St, Mesa, AZ 85201. Call (555) 555-0142. <a href="mailto:hello@sampletote.example">hello@sampletote.example</a>
<a href="https://www.facebook.com/sharer/sharer.php?u=x">Share</a><a href="https://www.facebook.com/sampletoteco">Facebook</a><a href="https://instagram.com/sampletoteco/">IG</a></footer></body></html>`;
const page = { text: pageText(html), html };
const good = {
  phone: "(555) 555-0142", email: "hello@sampletote.example", city: "Mesa", state: "AZ", zip: "85201", tagline: "Skip the boxes. Rent the totes.", legalName: "Sample Tote Co LLC",
  booking: { value: "form", quote: "Request a quote and we'll text you back" },
  radiusMiles: { value: 40, quote: "We deliver within 40 miles of Mesa" },
  noticeDays: { value: 3, quote: "book at least three days ahead" },
  closedDays: { value: ["Sunday"], quote: "Closed Sundays" },
  packages: [{ name: "Two Bedroom", totes: 30, dollies: 2, price: "$129", period: "2 weeks", description: "30 totes and 2 dollies" }],
  extras: [{ name: "Extra week", price: "$25", addsDays: 7, quote: "Extra week is $25" }],
  fees: { missingTote: { value: "$20", quote: "Lost totes are $20 each" } },
  faqs: [{ q: "Are the totes clean?", a: "Yes, every tote is washed and sanitized between rentals." }],
};

describe("reading a business's website", () => {
  it("keeps what the page says", () => {
    expect(readDetails(good, page)).toMatchObject({
      phone: "(555) 555-0142", email: "hello@sampletote.example", zip: "85201", city: "Mesa", state: "AZ", radiusMiles: 40, noticeDays: 3, closedWeekdays: [0], booking: "form",
      legalName: "Sample Tote Co LLC", tagline: "Skip the boxes. Rent the totes.", facebook: "https://www.facebook.com/sampletoteco", instagram: "https://www.instagram.com/sampletoteco/",
      terms: { missing_tote_cents: 2000 }, packages: [{ totes: 30, dollies: 2, price_cents: 12900 }], extras: [{ name: "Extra week", price_cents: 2500, adds_days: 7 }], faqs: [{ q: "Are the totes clean?" }],
    });
  });
  it("drops anything the page doesn't back up", () => {
    const made = readDetails(
      {
        phone: "(555) 555-9999", email: "other@sampletote.example", zip: "85203", tagline: "The best totes in Arizona", legalName: "Sample Tote Co",
        booking: { value: "online", quote: "Book your dates online now" },
        radiusMiles: { value: 60, quote: "We deliver within 40 miles of Mesa" },
        noticeDays: { value: 5, quote: "" },
        closedDays: { value: ["Monday"], quote: "Closed Sundays" },
        packages: [{ name: "Big", totes: 30, price: "$189" }],
        extras: [{ name: "Extra week", price: "$12", quote: "Extra week is $25" }],
        fees: { missingTote: { value: "$50", quote: "Lost totes are $20 each" } },
        faqs: [{ q: "Do you deliver on holidays?", a: "Yes, always." }],
      },
      page,
    );
    expect(made).toEqual({ ...EMPTY_DETAILS, instagram: made.instagram, facebook: made.facebook, color: null });
  });
  it("copes with a bad reply", () => {
    for (const x of [null, [], "no", { packages: "x", extras: 4, fees: [] }]) expect(readDetails(x, page).packages).toEqual([]);
  });
  it("matches whole prices only", () => {
    expect(priceOnPage(2500, "is $25.")).toBe(true);
    expect(priceOnPage(2500, "is $250")).toBe(false);
    expect(priceOnPage(2500, "is $25.50")).toBe(false);
    expect(priceOnPage(120000, "just $1,200 total")).toBe(true);
  });
  it("picks their own useful pages and their logo", () => {
    expect(pagesToRead(html, "https://sampletote.example/")).toEqual(["https://sampletote.example/pricing", "https://sampletote.example/faqs", "https://sampletote.example/contact-us"]);
    expect(logoCandidates(html, "https://sampletote.example/")).toEqual(["https://cdn.example.com/logo.png?v=1&w=200"]);
  });
});

describe("lessons from the first real sites", () => {
  const read = (raw: object, text: string, notes?: string) => readDetails(raw, { text, html: text, notes });
  it("doesn't let a dolly priced by the week extend the rental", () => {
    const x = read({ extras: [{ name: "Dolly", price: "$7", addsDays: 7, addsDollies: 1, quote: "Dolly $7 per week" }, { name: "Extra week", price: "$30", addsDays: 7, quote: "Extra week $30" }] }, "Dolly $7 per week. Extra week $30.").extras;
    expect(x.map((e) => [e.name, e.adds_days, e.adds_dollies])).toEqual([["Dolly", 0, 1], ["Extra week", 7, 0]]);
  });
  it("doesn't take opening hours for a delivery window", () => {
    expect(read({ timeWindows: [{ value: "8 AM - 5 PM", quote: "Open 8 AM - 5 PM" }] }, "Open 8 AM - 5 PM daily").timeWindows).toEqual([]);
  });
  it("stays quiet about booking when the page points both ways", () => {
    const form = { booking: { value: "form", quote: "Send us a request" } };
    expect(read(form, "Send us a request and we reply.").booking).toBe("form");
    expect(read(form, "Send us a request. Add totes at checkout.").booking).toBeNull();
    expect(read({ booking: { value: "dm", quote: "bio says DM to book" } }, "", "Instagram bio says DM to book.").booking).toBe("dm");
    // Notes are for booking only
    expect(read({ tagline: "Bio says DM to book" }, "", "Instagram bio says DM to book.").tagline).toBeNull();
  });
  it("gets past a site builder's megabytes of code to the words", () => {
    const css = ".box{color:red}".repeat(70_000);
    const big = `<!doctype html><html><head><meta name="theme-color" content="#336699"><style data-x>${css}</style><script>var a="${"x".repeat(60_000)}"</script><script type="application/ld+json">{"logo":"https://cdn.example.com/l.png"${" ".repeat(30_000)}}</script></head><body><svg>${"<animate/>".repeat(20_000)}</svg><p>20 bins, $79</p><a href="/pricing">Pricing</a></body></html>`;
    const slim = slimHtml(big, 100_000);
    expect(pageText(slim)).toBe("20 bins, $79\nPricing");
    expect(pagesToRead(slim, "https://sampletote.example/")).toEqual(["https://sampletote.example/pricing"]);
    expect(slim).toContain("cdn.example.com/l.png");
    expect(slim).toContain("theme-color");
    // Cut in the middle of the styling: nothing, never code
    expect(pageText(big.slice(0, 5000))).toBe("");
    expect(slimHtml('const a="<style>x</style>"', 100)).toBe('const a="<style>x</style>"');
    expect(pageText("<p>We&#x27;ll text you</p>")).toBe("We'll text you");
  });
  it("reads a site that's built in the browser from its scripts", () => {
    const shell = '<div id="root"></div><script type="module" src="/assets/index-a1.js"></script><script src="https://tracker.example/t.js"></script>';
    expect(scriptsToRead(shell, "https://sampletote.example/", 4)).toEqual(["https://sampletote.example/assets/index-a1.js"]);
    const js = `const a="use strict",c="flex items-center px-4 Text";e.jsx("h1",{className:"text-lg font-bold",children:"Rent totes, skip cardboard"}),t('Don\\'t buy boxes.'),n("(555) 555-0142"),p("$79"),q("hello@sampletote.example"),z("some-key")`;
    expect(scriptText(js).split("\n")).toEqual(["Rent totes, skip cardboard", "Don't buy boxes.", "(555) 555-0142", "$79", "hello@sampletote.example"]);
  });
});

describe("putting it together", () => {
  const site = readDetails(good, page);
  it("uses Grokbot's sightings only for blanks", () => {
    const seen = reportedDetails({ phone: "555-555-0100", booking: "dm", zip: "97201", packages: [{ name: "Studio", totes: 15, price: "$79" }] });
    const m = mergeDetails(site, seen);
    expect([m.phone, m.booking, m.zip, m.city]).toEqual(["(555) 555-0142", "form", "85201", "Mesa"]);
    expect(mergeDetails(null, seen)).toMatchObject({ booking: "dm", city: "Portland", packages: [{ name: "Studio" }] });
    expect(missingFromProfile(seen)).toEqual(["email"]);
    expect(reportedDetails({ booking: "carrier pigeon", phone: "123" })).toEqual({});
  });
  it("points out a plan only with a reason", () => {
    expect(recommendPlan({ ...EMPTY_DETAILS, booking: "online" }, "https://x.example")?.plan).toBe("outside");
    expect(recommendPlan({ ...EMPTY_DETAILS, booking: "form" }, "https://x.example")?.plan).toBe("own_brand");
    expect(recommendPlan(EMPTY_DETAILS, null)?.plan).toBe("own_brand");
    expect(recommendPlan(EMPTY_DETAILS, "https://x.example")).toBeNull();
    expect(recommendPlan(null, null)).toBeNull();
    // What they agreed to beats what their site suggests
    expect(recommendPlan({ ...EMPTY_DETAILS, booking: "online" }, "https://x.example", "max")?.plan).toBe("max");
  });
  it("fills blanks and never what the owner set", () => {
    const b = { plan: "own_brand", contact_phone: "owner's", contact_email: "me@x.example", extras: [], faqs: [], closed_weekdays: [], agreement_terms: {}, min_notice_days: 2, brand_color: "#FACC15" };
    const p = fillPatch(b, { ...site, color: "#112233" }, true, "https://sampletote.example/");
    expect(p).not.toHaveProperty("contact_phone");
    expect(p).not.toHaveProperty("contact_email");
    expect(p).toMatchObject({ website_url: "https://sampletote.example/", min_notice_days: 3, brand_color: "#112233", legal_name: "Sample Tote Co LLC", closed_weekdays: [0] });
    // Later on, a notice or color could be the owner's choice
    const later = fillPatch(b, { ...site, color: "#112233" }, false);
    expect(later).not.toHaveProperty("min_notice_days");
    expect(later).not.toHaveProperty("brand_color");
    // A city site carries our brand
    const city = fillPatch({ ...b, plan: "network" }, { ...site, logoUrl: "https://x/logo.png" }, true, "https://sampletote.example/");
    for (const k of ["website_url", "tagline", "logo_url", "faqs", "brand_color"]) expect(city).not.toHaveProperty(k);
  });
  it("starts the delivery area where they are", () => {
    expect(startingZip(site, "Mesa", "AZ")).toBe("85201");
    expect(startingZip(site, "Portland", "Oregon")).toMatch(/^97/);
    expect(startingZip(EMPTY_DETAILS, null, null)).toBeNull();
  });
  it("lists what's still needed", () => {
    expect(detailGaps({ plan: "own_brand", home_zip: "85201" }, true)).toEqual(["packages", "logo_url", "contact_phone", "legal_name"]);
    expect(readPrefilled({ fields: ["extras", "owner_id"], samplePrices: true })).toEqual({ fields: ["extras"], samplePrices: true, seen: false });
  });
});

describe("a quick read for the pack, a full one at signup", () => {
  it("reads two pages for the pack: prices and contact", () => {
    expect(pagesToRead(html, "https://sampletote.example/", "quick")).toEqual(["https://sampletote.example/pricing", "https://sampletote.example/contact-us"]);
  });
  it("asks only for what the pack shows, by the same rules", () => {
    const quick = detailsPrompt("Sample", "Mesa, AZ", "TEXT", null, "quick");
    const full = detailsPrompt("Sample", "Mesa, AZ", "TEXT");
    for (const k of ["phone", "booking", "packages", "tagline", "radiusMiles"]) expect(quick).toContain(`"${k}"`);
    for (const k of ["faqs", "fees", "extras", "timeWindows"]) {
      expect(quick).not.toContain(`"${k}"`);
      expect(full).toContain(`"${k}"`);
    }
    const rule = quick.split("\n").find((l) => l.startsWith("- booking:"));
    expect(full).toContain(rule);
  });
  it("knows when there's more to read", () => {
    expect(needsRead(null, null, "quick")).toBe(true);
    expect(needsRead({ v: 3, depth: "quick" }, "2026-01-01", "quick")).toBe(false);
    expect(needsRead({ v: 3, depth: "quick" }, "2026-01-01", "full")).toBe(true);
    // Saved before there were two kinds: those were full
    expect(needsRead({ v: 3 }, "2026-01-01", "full")).toBe(false);
  });
});
