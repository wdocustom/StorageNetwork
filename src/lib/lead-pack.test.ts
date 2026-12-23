import { describe, expect, it } from "vitest";
import { igHandle, leadPackCount, normalizeLeadPack, siteLabel, suggestPackSlug, telHref } from "./lead-pack";

const base = {
  business: { name: "Pretty Packed | Moving Totes AZ", website: "prettypackedtotes.com", area: "Phoenix Valley", color: "#E8649A" },
  groups: [
    {
      title: "Listing agents",
      leads: [
        { name: "Openshaw Real Estate Group", url: "https://openshawrealestategroup.com/", area: "Gilbert", instagram: "https://www.instagram.com/openshawrealestategroup/", phone: '"(480) 930-4397"', email: '"heather@heatheropenshaw.com"' },
        { name: "" },
      ],
    },
  ],
};

describe("normalizeLeadPack", () => {
  it("cleans contacts: quotes, https, Instagram handles", () => {
    const r = normalizeLeadPack(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const l = r.pack.groups[0].leads;
    expect(l).toHaveLength(1);
    expect(l[0].phone).toBe("(480) 930-4397");
    expect(l[0].email).toBe("heather@heatheropenshaw.com");
    expect(r.pack.business.website).toBe("https://prettypackedtotes.com/");
    expect(normalizeLeadPack({ ...base, groups: [{ title: "x", leads: [{ name: "A", instagram: "@valleyorganizingaz" }] }] }).ok && true).toBe(true);
  });
  it("drops unsafe links and bad colors", () => {
    const r = normalizeLeadPack({
      ...base,
      business: { ...base.business, color: "pink", website: "javascript:alert(1)" },
      posts: [
        { title: "Moving soon", url: "javascript:alert(1)" },
        { title: "Pro Movers before 2027", url: "https://www.reddit.com/r/AskPhoenix/comments/x", source: "r/AskPhoenix", confirmed: true },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pack.business.color).toBeNull();
    expect(r.pack.business.website).toBeNull();
    expect(r.pack.posts).toHaveLength(1);
    expect(leadPackCount(r.pack)).toBe(2);
  });
  it("needs a name, an area and at least one lead", () => {
    expect(normalizeLeadPack({ business: { area: "X" }, groups: base.groups }).ok).toBe(false);
    expect(normalizeLeadPack({ business: { name: "X" }, groups: base.groups }).ok).toBe(false);
    expect(normalizeLeadPack({ business: base.business, groups: [] }).ok).toBe(false);
  });
});

describe("display helpers", () => {
  it("formats links", () => {
    expect(telHref("(480) 930-4397")).toBe("tel:+14809304397");
    expect(igHandle("https://www.instagram.com/apollotempe/")).toBe("@apollotempe");
    expect(siteLabel("https://www.ramblertempe.com/")).toBe("ramblertempe.com");
    expect(suggestPackSlug("Pretty Packed | Moving Totes AZ")).toBe("prettypacked");
  });
});
