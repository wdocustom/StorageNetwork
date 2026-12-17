#!/usr/bin/env npx tsx
// ═══════════════════════════════════════════════════════════════════════════
// Link-preview (Open Graph) images, drawn here and saved as static PNGs
// next to the pages they belong to (app/**/opengraph-image.png).
//
// They used to be drawn on request by the app (next/og), which put a 1.4 MB
// image renderer into the Cloudflare Worker for four pictures. Static files
// are served from Workers assets, outside the app.
//
// Prices are drawn into some of them. When a price or headline changes:
//   npx tsx scripts/og-images/render.tsx
// then commit the PNGs. Alt text lives in opengraph-image.alt.txt beside each.
// ═══════════════════════════════════════════════════════════════════════════

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import plans, { alt as plansAlt } from "./plans";
import shedsAndCoops, { alt as shedsAlt } from "./sheds-and-coops";
import toteRacks, { alt as toteRacksAlt } from "./tote-racks";
import rentals, { alt as rentalsAlt } from "./rentals";

const APP = join(__dirname, "../../src/app");
const IMAGES: [dir: string, draw: () => Response, alt: string][] = [
  ["plans", plans, plansAlt],
  ["plans/sheds-and-coops", shedsAndCoops, shedsAlt],
  ["plans/tote-racks", toteRacks, toteRacksAlt],
  ["rentals", rentals, rentalsAlt],
  // /rentals/join sets its own openGraph fields, which replace (not extend)
  // what it would inherit from /rentals, so it gets its own copy.
  ["rentals/join", rentals, rentalsAlt],
];

(async () => {
  for (const [dir, draw, alt] of IMAGES) {
    const png = Buffer.from(await draw().arrayBuffer());
    writeFileSync(join(APP, dir, "opengraph-image.png"), png);
    writeFileSync(join(APP, dir, "opengraph-image.alt.txt"), alt);
    console.log(`${dir}/opengraph-image.png  ${(png.length / 1024).toFixed(0)} KB`);
  }
})();
