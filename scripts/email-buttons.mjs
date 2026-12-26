// Draws the main-button pictures for our emails (src/lib/emails/components/
// emailParts.ts says why they're pictures). Adds the missing ones; pass --all
// to redraw every one. Needs Playwright's Chromium and the Inter font.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const labels = [...readFileSync(`${root}src/lib/emails/components/buttonLabels.ts`, "utf8").matchAll(/^ {2}"(.+)",$/gm)].map((m) => JSON.parse(`"${m[1]}"`));
// Same rule as buttonSlug
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 150 } });
await page.setContent(`<style>
  body{margin:0;width:900px;height:150px;background:#facc15;color:#000;display:flex;align-items:center;justify-content:center;gap:26px;font:800 46px Inter;letter-spacing:-.6px;white-space:nowrap}
</style><span></span><svg width="42" height="34" viewBox="0 0 42 34" fill="none" stroke="#000" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17h33M25 5l12 12-12 12"/></svg>`);
let drawn = 0;
for (const label of labels) {
  const file = `${root}public/email/buttons/${slug(label)}.png`;
  if (existsSync(file) && !process.argv.includes("--all")) continue;
  await page.evaluate((text) => {
    const el = document.querySelector("span");
    el.textContent = text;
    document.body.style.fontSize = "46px";
    // A long label shrinks to fit
    document.body.style.fontSize = `${Math.min(46, Math.floor((46 * 760) / el.offsetWidth))}px`;
  }, label);
  await page.screenshot({ path: file });
  drawn++;
}
await browser.close();
console.log(`${drawn} drawn, ${labels.length} labels`);
