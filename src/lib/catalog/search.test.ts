import { describe, expect, it } from "vitest";
import { searchPlans, searchWords, type SearchEntry } from "./search";

const entry = (title: string, words: string, popularity: number): SearchEntry => ({
  slug: title, title, note: "", href: "", titleWords: searchWords(title).join(" "), words: searchWords(words).join(" "), popularity,
});
const all = [
  entry("27-Gallon Tote Rack", "Tote Racks garage HDX tote rack plans", 100),
  entry("Mini Tote Rack (6.5 qt)", "Tote Racks closet craft room", 70),
  entry("10 × 12 Storage Shed", "Sheds & Coops garden", 50),
  entry("4 × 8 Raised Chicken Coop", "Sheds & Coops hens backyard", 40),
];
const find = (q: string) => searchPlans(all, q).map((e) => e.title);

describe("the hub search", () => {
  it("narrows by every word, best and most built first", () => {
    expect(find("tote rack")).toEqual(["27-Gallon Tote Rack", "Mini Tote Rack (6.5 qt)"]);
    expect(find("mini tote")).toEqual(["Mini Tote Rack (6.5 qt)"]);
    // Named for it beats merely filed beside it
    expect(find("coops")[0]).toBe("4 × 8 Raised Chicken Coop");
  });
  it("takes sizes, plurals, half-typed words and plain questions", () => {
    expect(find("10x12")).toEqual(["10 × 12 Storage Shed"]);
    expect(find("10 by 12 sheds")).toEqual(["10 × 12 Storage Shed"]);
    expect(find("27 gal")).toEqual(["27-Gallon Tote Rack"]);
    expect(find("6.5")).toEqual(["Mini Tote Rack (6.5 qt)"]);
    expect(find("how to build a chicken coop")).toEqual(["4 × 8 Raised Chicken Coop"]);
  });
  it("finds nothing for a plan we don't have, or only filler", () => {
    expect(find("pergola")).toEqual([]);
    expect(find("diy plans")).toEqual([]);
  });
});
