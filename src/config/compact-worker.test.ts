import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain .mjs build script, no types
import { bundleEntry, escapeNonAscii } from "../../scripts/compact-worker.mjs";

const run = (code: string) => new Function(`return ${code}`)();

describe("escapeNonAscii (scripts/compact-worker.mjs)", () => {
  const cases: [string, string, string][] = [
    ["a regex", "/^(.+?) — \\d+$/", "Garage — 12"],
    ["a character class", "/[⅛¼½″”]/", "½"],
    ["a needlessly escaped character", "/a\\—b/", "a—b"],
    ["a literal backslash before one", "/a\\\\—b/", "a\\—b"],
    ["a String.raw pattern", "new RegExp(String.raw`(\\d+)\\s?(?:′|’)`)", "12 ′"],
    ["an emoji in a unicode regex", "/^[😀📦]$/u", "📦"],
  ];
  it.each(cases)("keeps the meaning of %s", (_, code, sample) => {
    const out = escapeNonAscii(code) as string;
    expect(out).toMatch(/^[\x00-\x7f]*$/);
    expect(run(code).test(sample)).toBe(true);
    expect(run(out).test(sample)).toBe(true);
  });

  it("keeps the meaning of strings and templates", () => {
    const code = "[\"3′ 6″ – café\", `${1}\\\\—😀`]";
    const out = escapeNonAscii(code) as string;
    expect(out).toMatch(/^[\x00-\x7f]*$/);
    expect(run(out)).toEqual(run(code));
  });

  it("leaves plain ASCII alone", () => {
    expect(escapeNonAscii("const a = /\\u2014/;")).toBe("const a = /\\u2014/;");
  });

  // In String.raw an escape stays as typed: fine in a pattern for RegExp,
  // wrong in text people read. Check any new file before adding it here.
  it("finds special characters in String.raw only where they are regex patterns", () => {
    const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const found = files.filter((f) => /String\.raw`[^`]*[^\x00-\x7f]/.test(readFileSync(`src/${f}`, "utf8")));
    expect(found).toEqual(["lib/measure-units.ts"]);
  });
});

// One special character left anywhere in the uploaded script doubles the
// memory of the whole app, and puts every server over Cloudflare's 128 MB.
it("the worker entry is plain ASCII, comments and all", async () => {
  const out: string = await bundleEntry();
  expect(out).toMatch(/^[\x00-\x7f]*$/);
  expect(out).toContain('from"../.open-next/worker.js"');
  expect(out).toContain("/api/cron/mini-upsell");
  expect(readFileSync("wrangler.jsonc", "utf8")).toContain('"main": ".open-next/cloudflare-worker.mjs"');
});
