import { describe, expect, it } from "vitest";
import { areaZips, introDm, packDm, prospectKey, readProspect } from "./tote-prospects";
import { checkText } from "./max-playbook";

describe("readProspect", () => {
  it("cleans what Grokbot sends and drops social links as a website", () => {
    const r = readProspect({ name: "Desert Tote Co | Moving Totes", area: "Mesa, AZ", website: "linktr.ee/dtc", instagram: "@DesertTote.Co", profileUrl: "instagram.com/deserttote.co" });
    expect(r.error).toBeNull();
    expect(r.prospect).toMatchObject({ website: null, instagram: "deserttote.co", profileUrl: "https://instagram.com/deserttote.co" });
    expect(readProspect({ name: "X" }).error).toMatch(/area/);
  });

  it("keys on website, then Instagram, then name and area", () => {
    expect(prospectKey({ name: "A", area: "B", website: "https://www.totes.com/x", instagram: "a" })).toBe("site:totes.com");
    expect(prospectKey({ name: "A", area: "B", website: null, instagram: "a.b" })).toBe("ig:a.b");
    expect(prospectKey({ name: "Tote Co.", area: "Mesa, AZ", website: null, instagram: null })).toBe("name:toteco|mesaaz");
  });
});

describe("areaZips", () => {
  it("finds the city's ZIPs from the area or a ZIP", () => {
    expect(areaZips("Gilberts, IL", null)).toContain("60136");
    expect(areaZips("Mesa, Gilbert & Chandler AZ", null).length).toBeGreaterThan(20);
    expect(areaZips("", "60136")).toContain("60136");
    expect(areaZips("Somewhere", null)).toEqual([]);
    for (const c of ["St. Louis, MO", "St Louis, MO", "Ft. Worth, TX", "Winston-Salem, NC", "O'Fallon, MO"]) expect(areaZips(c, null).length, c).toBeGreaterThan(0);
  });
});

describe("DMs", () => {
  it("are plain, short and pass the DM check", () => {
    const p = { name: "Desert Tote Co | Moving Totes", area: "Mesa, AZ" };
    expect(introDm(p)).toContain("Hi Desert Tote Co!");
    expect(introDm(p)).toContain("around Mesa");
    expect(packDm(p, "https://storage-network.app/rentals/for/abc", 31)).toContain("31 local partners");
    for (const t of [introDm(p), packDm(p, "https://storage-network.app/rentals/for/abc", 31)]) expect(checkText(t, { saidToPeople: true })).toEqual([]);
    expect(introDm({ name: "Tote-ally Moving", area: "Austin, TX" })).toContain("Hi Tote-ally Moving!");
  });
});
