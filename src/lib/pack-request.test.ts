import { describe, expect, it } from "vitest";
import { buildLeadPackEmail } from "@/lib/emails/leadPackTemplate";
import { stepOf } from "@/lib/outreach-steps";
import { businessName, publicSite, readEntry } from "./pack-entry";
import { emailHost, emailKey, nameCore, packArea, packEmail, sameBusiness, samePlace } from "./pack-request";

describe("what they typed", () => {
  it("knows a website, an Instagram, a name and a page we can't open", () => {
    expect(readEntry(" www.SaguaroTotes.com/prices ")).toEqual({ kind: "site", url: "https://www.saguarototes.com/" });
    expect(readEntry("@Saguaro.Totes")).toEqual({ kind: "instagram", handle: "saguaro.totes" });
    expect(readEntry("https://www.instagram.com/saguarototes/?hl=en")).toEqual({ kind: "instagram", handle: "saguarototes" });
    expect(readEntry("Saguaro Totes")).toEqual({ kind: "name", name: "Saguaro Totes" });
    expect(readEntry("facebook.com/saguarototes")).toEqual({ kind: "social" });
    expect(readEntry("https://otter.storage-network.app")).toEqual({ kind: "ours" });
    expect(readEntry("  ")).toBeNull();
  });

  it("only opens public websites", () => {
    for (const bad of ["http://127.0.0.1/", "localhost", "http://10.0.0.8", "http://[::1]/", "http://2130706433/", "0x7f.1", "metadata.google.internal", "a.local", "totes.com:8080", "http://me:pw@totes.com", "file:///etc/passwd", "ftp://totes.com"]) expect(publicSite(bad), bad).toBeNull();
    expect(publicSite("totes.co")).toBe("https://totes.co/");
  });

  it("keeps links and markup out of the business name, since it goes in an email", () => {
    for (const bad of ["Win big at cheap-pills.com", "<b>Totes</b>", "https://x.y", "www.totes", "me@totes.com", "x", "12345", "a".repeat(81)]) expect(businessName(bad), bad).toBeNull();
    expect(businessName("  Bob & Sons'  Tote Co. ")).toBe("Bob & Sons' Tote Co.");
  });

  it("places a city, a ZIP or a metro", () => {
    expect(packArea("mesa, az")).toEqual({ area: "Mesa, AZ", zip: null });
    expect(packArea("Mesa Arizona")).toEqual({ area: "Mesa, AZ", zip: null });
    expect(packArea("60136")).toEqual({ area: "Gilberts, IL", zip: "60136" });
    expect(packArea("Mesa, Gilbert & Chandler AZ")?.area).toBe("Mesa, Gilbert & Chandler, AZ");
    expect(packArea("St. Louis, MO")?.area).toBe("St. Louis, MO");
    for (const bad of ["Mesa", "nowhere, AZ", "", "99999", "<i>Mesa, AZ"]) expect(packArea(bad), bad).toBeNull();
  });

  it("checks the email", () => {
    expect(packEmail(" Me@Totes.com ")).toBe("me@totes.com");
    for (const bad of ["me", "me@totes", "a@b.com,c@d.com", "a@b.com\nBcc: c@d.com"]) expect(packEmail(bad)).toBeNull();
  });
});

describe("one free pack per business", () => {
  const b = (name: string, area = "Mesa, AZ", website: string | null = null, instagram: string | null = null) => ({ name, area, website, instagram });
  it("sees through another spelling, a missing website or a different page", () => {
    const first = b("Saguaro Totes", "Mesa, AZ", "https://saguarototes.com/", "saguarototes");
    expect(sameBusiness(first, b("The Saguaro Tote Rentals LLC"))).toBe(true);
    expect(sameBusiness(first, b("Anything", "Tulsa, OK", "https://www.saguarototes.com/prices"))).toBe(true);
    expect(sameBusiness(first, b("Anything", "Mesa, AZ", null, "SaguaroTotes"))).toBe(true);
    expect(sameBusiness(first, b("saguaro bins", "85201"))).toBe(true);
  });
  it("keeps different businesses apart", () => {
    const first = b("Saguaro Totes", "Mesa, AZ", "https://saguarototes.com/");
    expect(sameBusiness(first, b("Saguaro Totes", "Mesa, AZ", "https://saguarobins.com/"))).toBe(false);
    expect(sameBusiness(first, b("Saguaro Totes", "Tulsa, OK"))).toBe(false);
    expect(sameBusiness(first, b("Copper Totes"))).toBe(false);
    // Named after the city: the rest of the name counts
    expect(sameBusiness(b("Mesa Tote Rentals"), b("Mesa Moving Bins"))).toBe(false);
    expect(sameBusiness(b("Mesa Tote Rentals"), b("Mesa Tote Rental LLC"))).toBe(true);
    expect(nameCore("Totes", "Mesa, AZ")).not.toBe("");
  });
  it("knows the same inbox and the same area", () => {
    expect(emailKey("J.Doe+two@GoogleMail.com")).toBe("jdoe@gmail.com");
    expect(emailKey("j.doe+x@totes.com")).toBe("j.doe@totes.com");
    expect(emailHost("me@saguarototes.com")).toBe("saguarototes.com");
    expect(emailHost("me@yahoo.com")).toBeNull();
    expect(samePlace({ area: "Mesa, AZ" }, { area: "85201", zip: "85201" })).toBe(true);
    expect(samePlace({ area: "Mesa, AZ" }, { area: "Tulsa, OK" })).toBe(false);
    expect(samePlace({ area: "Mesa, AZ" }, { area: "Phoenix Valley" })).toBeNull();
  });
});

describe("the email", () => {
  const mail = buildLeadPackEmail({ requestId: "r1", business: "Bob & Sons", area: "Mesa, AZ", url: "https://storage-network.app/rentals/for/abc", leads: 24, expires: "2027-02-09T12:00:00Z", groups: [{ title: "Movers", leads: 7 }, { title: "None", leads: 0 }] });
  it("has the link, the counts and a way out, escaped", () => {
    expect(mail.html).toContain("Bob &amp; Sons");
    expect(mail.html).toContain("https://storage-network.app/rentals/for/abc");
    expect(mail.html).toContain("from=pack");
    expect(mail.text).toContain("until February 9");
    expect(mail.text).toContain("Movers: 7");
    expect(mail.text).not.toContain("None");
    expect(mail.html.length).toBeLessThan(50_000);
  });
});

describe("in Outreach", () => {
  it("someone who asked on the site wants it, until they open it", () => {
    const sent = { intro: null, saidYes: null, link: null, checkIn: null, declined: null };
    const asked = { email: "me@totes.com", at: "2026-12-26", sent: true };
    const pack = { url: "", leads: 9, views: 0, clicks: 0, signedUp: null };
    expect(stepOf({ status: "ready", pack, sent, asked })).toBe("yes");
    expect(stepOf({ status: "ready", pack: { ...pack, views: 1 }, sent, asked })).toBe("opened");
  });
});
