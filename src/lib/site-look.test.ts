import { describe, expect, it } from "vitest";
import { artPrompt, contrast, dressSample, heroLine, lookFor, lookPrompt, lookVars, networkLook, packWork, pageLook, readArtCheck, readIdea, readLook, SAMPLE_SITES, voiceLine } from "./site-look";
import { existsSync } from "fs";

const idea = {
  character: "a pelican in a captain's hat", scene: "The pelican carries three totes along a pier at sunrise.", style: "screen print in teal and coral", font: "chunky", shape: "round",
  ground: "#0f4c5c", color: "#e36414", headline: "Pack your totes. We'll make waves.", steps: ["Totes wash ashore", "You pack and set sail", "We reel in the empties"], pick: "The captain's pick", signoff: "Smooth sailing.", alt: "A pelican with totes",
};
const stored = { ...readIdea(idea)!, v: 1, art: "/looks/net-porch.webp", artAlt: "", madeAt: "" };
const biz = { slug: "pelican", plan: "own_brand" as const, brand_color: "#E36414", city: "tampa", look: stored };

describe("whose look a site wears", () => {
  it("gives own-brand and MAX sites theirs, and city sites ours", () => {
    expect(lookFor(biz).look.headline).toBe(idea.headline);
    expect(lookFor({ ...biz, plan: "network" }).look.headline).toBe("Moving totes, delivered across Tampa.");
    expect(lookFor({ ...biz, plan: "network", max_marketing_status: "active" }).look.headline).toBe(idea.headline);
    expect(lookFor({ ...biz, plan: "network", max_marketing_status: "canceled" }).color).toBe("#FFC42E");
  });
  it("is plain in their color until one is made, or when the owner turns it off", () => {
    for (const look of [null, { ...stored, off: true }, { junk: 1 }]) {
      const x = lookFor({ ...biz, look });
      expect(x.look.art).toBeNull();
      expect(x.color).toBe("#E36414");
    }
  });
  it("uses the color made for them only until they pick one", () => {
    const look = { ...stored, color: "#112233" };
    expect(lookFor({ ...biz, brand_color: "#FACC15", look }).color).toBe("#112233");
    expect(lookFor({ ...biz, look }).color).toBe("#E36414");
  });
  it("only dresses our sample site", () => {
    const b = { slug: "demo-totes", name: "Demo", tagline: "x", brand_color: "#000000", logo_url: null };
    expect(dressSample(b).name).toBe("Otter Haul");
    expect(dressSample({ ...b, slug: "tote-co" })).toEqual({ ...b, slug: "tote-co" });
  });
});

describe("what it says", () => {
  it("drops lines that promise things or run long", () => {
    for (const bad of ["Free delivery today", "The best totes in town", "Totes from $49", "Same-day drop-off", "Eco totes, zero waste", "#1 in Tampa", "x".repeat(60), "<b>Hi there</b>", 7]) expect(voiceLine(bad, 46)).toBeNull();
    expect(voiceLine("Call the Boss!!! — he knows", 46)).toBe("Call the Boss!, he knows");
  });
  it("keeps all three steps in one voice", () => {
    expect(readIdea(idea)!.steps[0]).toBe("Totes wash ashore");
    expect(readIdea({ ...idea, steps: ["Free totes arrive", "You pack", "We reel in the empties"] })!.steps).toEqual(["We drop them off", "You pack and move", "We pick them up"]);
    expect(readIdea({ ...idea, headline: "Guaranteed cheapest" })).toBeNull();
    expect(readIdea({ ...idea, font: "network" })!.font).toBe("classic");
  });
  it("doesn't say their tagline twice", () => {
    expect(heroLine("Skip the boxes. Call the Boss. Totes brought to your door and back.", "Skip the boxes. Call the Boss.", null)).toBe("Totes brought to your door and back.");
    expect(heroLine("Totes for Tampa.", "Pack light.", "Tampa")).toBe("Totes for Tampa.");
    expect(heroLine(null, "Pack light.", "Tampa")).toContain("in Tampa");
  });
  it("passes their words along as quoted facts", () => {
    const p = lookPrompt({ name: 'Bins "R" Go', tagline: null, city: null, color: null, hasLogo: false });
    expect(p).toContain('"Bins \\"R\\" Go"');
    expect(p).toContain("not chosen yet");
    expect(artPrompt(readIdea(idea)!, "#E36414", false)).toContain("No text");
  });
});

describe("pictures and colors", () => {
  it("turns away a picture with anything wrong", () => {
    const good = { text: false, odd: false, boxes: false, panel: false, unsafe: false, famous: false, totes: true, ground: "#abcdef" };
    expect(readArtCheck(good, "#000000")).toEqual({ ground: "#ABCDEF" });
    for (const k of ["text", "odd", "boxes", "panel", "unsafe", "famous"]) expect(readArtCheck({ ...good, [k]: true }, "#000000")).toBeNull();
    expect(readArtCheck({ ...good, totes: false }, "#000000")).toBeNull();
    expect(readArtCheck({}, "#000000")).toBeNull();
  });
  it("only shows pictures from our own storage", () => {
    expect(readLook({ ...stored, art: "https://elsewhere.example/x.png" })!.art).toBeNull();
    expect(readLook({ ...stored, art: "https://abc.supabase.co/storage/v1/object/public/tote-business-branding/looks/x/1.jpg" })!.art).not.toBeNull();
  });
  it("keeps words readable on any colors", () => {
    for (const brand of ["#FFFFFF", "#FACC15", "#777777", "#00FF00", "#0E1A2B", "#D7263D", "oops"])
      for (const ground of ["#FFFFFF", "#808080", "#FDC118", "#7F9F3F", "#C85A32", "#101010"]) {
        const v = lookVars({ shape: "soft", ground }, brand);
        expect(contrast(v["--ground"], v["--ground-ink"])).toBeGreaterThanOrEqual(4.4);
        expect(contrast(v["--deep"], "#FFFFFF")).toBeGreaterThanOrEqual(7);
        expect(contrast(v["--page"], "#0E1A2B")).toBeGreaterThan(10);
      }
  });
  it("has every built-in picture", () => {
    const arts = [...SAMPLE_SITES.map((s) => s.look), networkLook("a", null), networkLook("b", null), networkLook("c", null), ...(["pillar", "how-many", "vs-boxes", "season", "checklist", "route"] as const).map(pageLook)].map((l) => l.art!);
    for (const a of arts) expect(existsSync(`public${a}`), a).toBe(true);
  });
});

describe("the hourly job", () => {
  it("takes turns between reading websites and drawing", () => {
    expect([0, 7, 12, 23].map((h) => packWork(h)[0])).toEqual(["details", "looks", "details", "looks"]);
  });
});
