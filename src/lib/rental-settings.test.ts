import { describe, expect, it } from "vitest";
import { FILLED_FIELDS } from "@/lib/pack-prefilled";
import { SETTINGS_IDS, daysLine, readSection, stockLine } from "@/lib/rental-settings";

describe("rental settings", () => {
  it("opens the page an address names, and the menu otherwise", () => {
    for (const id of SETTINGS_IDS) expect(readSection({ search: "?tab=settings", hash: `#${id}` })).toBe(id);
    expect(readSection({ search: "?tab=settings", hash: "" })).toBeNull();
    expect(readSection({ search: "?tab=settings", hash: "#nope" })).toBeNull();
    expect(readSection({ search: "?tab=settings&connected=domain", hash: "" })).toBe("domain");
  });

  it("keeps the addresses already sent in emails working", () => {
    for (const id of ["google", "service-area", "profile", "domain"]) expect(SETTINGS_IDS).toContain(id);
  });

  it("sends every filled-in setting to a page that exists", () => {
    for (const f of Object.values(FILLED_FIELDS)) if (f.tab === "settings") expect(SETTINGS_IDS).toContain(f.anchor);
  });

  it("says the working days in a few words", () => {
    expect(daysLine([])).toBe("Every day");
    expect(daysLine(null)).toBe("Every day");
    expect(daysLine([0])).toBe("Closed Sun");
    expect(daysLine([6, 0])).toBe("Mon to Fri");
    expect(daysLine([1, 0])).toBe("Closed Sun, Mon");
    expect(daysLine([0, 1, 2])).toBe("Open 4 days");
    expect(daysLine([0, 1, 2, 3, 4, 5])).toBe("Open 1 day");
    expect(daysLine([0, 1, 2, 3, 4, 5, 6])).toBe("Closed every day");
  });

  it("says totes and notice", () => {
    expect(stockLine(100, 2)).toBe("100 totes");
    expect(stockLine(1200, 1)).toBe("1,200 totes");
    expect(stockLine(null, 0)).toBe("Same day");
    expect(stockLine(null, 2)).toBe("2 days' notice");
  });
});
