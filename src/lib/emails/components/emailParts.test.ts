import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUTTON_LABELS } from "./buttonLabels";
import { buttonSlug, detailsTable, emailButton } from "./emailParts";
import { masterEmailLayout } from "./masterEmailLayout";
import { marketingShell, promoFooter } from "../marketingLayout";

const src = path.resolve(__dirname, "../../..");
const picture = (label: string) => path.join(src, "../public/email/buttons", `${buttonSlug(label)}.png`);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(path.join(dir, e.name)) : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );
}
const emails = ["lib/emails", "lib/server", "app/actions", "app/api"].flatMap((d) => sources(path.join(src, d))).map((f) => ({ f: path.relative(src, f), code: readFileSync(f, "utf8") }));

describe("emailButton", () => {
  it("has a picture for every listed label", () => {
    expect(BUTTON_LABELS.filter((l) => !existsSync(picture(l)))).toEqual([]);
    expect(new Set(BUTTON_LABELS.map(buttonSlug)).size).toBe(BUTTON_LABELS.length);
  });

  it("has every label the emails use on the list", () => {
    const used = emails.flatMap(({ code }) => [...code.matchAll(/emailButton\([^\n]*?, "([^"\n]+)"\)/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(50);
    expect([...new Set(used)].filter((l) => !BUTTON_LABELS.includes(l))).toEqual([]);
  });

  it("falls back to yellow-on-black for a label with a name in it", () => {
    const html = emailButton("https://x.test/?a=1&b=2", "Reply to <Ana>");
    expect(html).toContain("color:#facc15");
    expect(html).toContain("Reply to &lt;Ana&gt;");
    expect(html).toContain("?a=1&amp;b=2");
    expect(html).not.toContain("<img");
  });
});

it("no email writes its own yellow button", () => {
  const own = emails.filter(({ f, code }) => /masterEmailLayout|emailShell|marketingShell/.test(code) && !f.includes("components/") && /<a [^>]*background(-color)?: ?#(facc15|FFC42E)/i.test(code)).map((e) => e.f);
  expect(own).toEqual([]);
});

describe("one page for every email", () => {
  const headline = /<h1 style="[^"]*">/;
  it("gives service and marketing emails the same headline", () => {
    const service = masterEmailLayout("Hi", detailsTable([["Totes", "20"]]));
    const marketing = marketingShell({ preheader: "p", headline: "Hi", bodyHtml: "", reason: "r", stillGet: "s", unsubscribe: { url: "https://x.test/u", label: "Unsubscribe" } });
    expect(service.match(headline)?.[0]).toBe(marketing.match(headline)?.[0]);
    expect(service).toContain("Sent by");
  });

  it("puts a promotional email's footer in the page footer, once", () => {
    const html = masterEmailLayout("Hi", `<p>Body</p>${promoFooter({ reason: "Because $& you asked.", unsubscribeUrl: "https://x.test/u" })}`);
    expect(html.match(/x\.test\/u/g)).toHaveLength(1);
    expect(html).not.toContain("Sent by");
    expect(html.indexOf("Because $&amp; you asked.")).toBeGreaterThan(html.indexOf("border-top:1px solid #262626"));
  });
});
