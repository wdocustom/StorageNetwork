import { readFileSync } from "node:fs";
import { DESIGN_VISIT_PARAMS, needsDesignVisit } from "@/lib/design-visit";

const needs = (address: string) => {
  const u = new URL(address, "https://storage-network.app");
  return needsDesignVisit(u.pathname, u.searchParams);
};

describe("which /design visits need the server", () => {
  it("lists everything the page reads from the address", () => {
    // A param missing here would be ignored: the pre-built page never sees it
    const view = readFileSync("src/app/design/DesignView.tsx", "utf8");
    const read = new Set([...view.matchAll(/\bparams\.(\w+)/g)].map((m) => m[1]));
    expect([...read].sort()).toEqual([...DESIGN_VISIT_PARAMS].sort());
  });

  it("sends installer, ZIP and quote links to the server, and nothing else", () => {
    for (const a of ["/design?installer=a-builder", "/design?utm_source=x&zip=68102", "/design?signal_id=1&installer_id=2", "/design?config=e30"]) expect([a, needs(a)]).toEqual([a, true]);
    for (const a of ["/design", "/design?fbclid=abc&utm_source=facebook", "/design/demo?zip=68102", "/?ref=a", "/join?ref=a"]) expect([a, needs(a)]).toEqual([a, false]);
  });
});

describe("/max", () => {
  it("is pre-built: the page never reads the address", () => {
    expect(readFileSync("src/app/max/page.tsx", "utf8")).not.toMatch(/searchParams|cookies\(|headers\(/);
  });
});
