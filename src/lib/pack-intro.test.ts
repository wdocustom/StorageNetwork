import { describe, expect, it } from "vitest";
import { checkText } from "@/lib/max-playbook";
import { mailto, ownDomain, packIntro } from "./pack-intro";

const biz = { name: "Desert Totes", area: "Mesa, AZ", site: "deserttotes.example" };

describe("packIntro", () => {
  it("speaks to each kind of partner, and never offers to pay", () => {
    const asks = ["Listing agents and real estate teams", "Organizers and home stagers", "Apartments, student housing and property managers", "Movers, junk removal and remodelers", "Something else"].map((k) => packIntro(k, biz, { name: "Ada" }));
    expect(new Set(asks.map((a) => a.body)).size).toBe(5);
    for (const a of asks) {
      expect(a.body).toContain("Hi Ada, this is Desert Totes");
      expect(checkText(a.body)).toEqual([]);
    }
    expect(asks[0].subject).toBe("Moving totes for your sellers");
  });

  it("leaves out a website they don't have, and encodes the email link", () => {
    const m = packIntro("Movers", { ...biz, site: null });
    expect(m.body).not.toContain("our site");
    expect(m.body.startsWith("Hi, this is")).toBe(true);
    expect(mailto("a@b.example", m)).toContain("body=Hi%2C%20this");
  });
});

describe("ownDomain", () => {
  it("is their domain, and never a site builder's or a social page's", () => {
    expect(ownDomain("https://www.deserttotes.com/book")).toBe("deserttotes.com");
    for (const u of [null, "nope", "https://desert.square.site/", "https://desert.wixsite.com/totes", "https://instagram.com/desert", "https://desert.storage-network.app"]) expect(ownDomain(u)).toBeNull();
  });
});
