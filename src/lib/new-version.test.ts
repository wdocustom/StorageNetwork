import { describe, expect, it } from "vitest";
import { isMissingCode, mayReload } from "./new-version";

describe("a tab from before a deploy", () => {
  it("tells a missing code file from a bug", () => {
    const chunk = Object.assign(new Error("Loading chunk 7051 failed.\n(error: https://x/_next/static/chunks/a.js)"), { name: "ChunkLoadError" });
    expect(isMissingCode(chunk)).toBe(true);
    expect(isMissingCode(new Error("Loading CSS chunk 12 failed."))).toBe(true);
    for (const e of [new TypeError("Cannot read properties of undefined"), new Error("Failed to fetch"), null, undefined, "x"]) expect(isMissingCode(e)).toBe(false);
  });
  it("reloads once, not in a loop", () => {
    expect(mayReload(null, 1_000_000)).toBe(true);
    expect(mayReload("995000", 1_000_000)).toBe(false);
    expect(mayReload("900000", 1_000_000)).toBe(true);
    expect(mayReload("junk", 1_000_000)).toBe(true);
  });
});
