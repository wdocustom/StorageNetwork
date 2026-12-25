// ═══════════════════════════════════════════════════════════════════════════
// Halve the memory the Worker's own code takes up.
//
// Wrangler runs this before it bundles (wrangler.jsonc "build.command"), on
// the server file `opennextjs-cloudflare build` made.
//
// Why: the whole app is one ~55 MB script. JavaScript engines keep a script
// at 1 byte per character only when every character fits in 1 byte; a single
// curly quote or em dash makes it 2 bytes for ALL of them. The bundler
// already escapes such characters in strings, but not inside regular
// expressions, and those ~120 leftovers doubled the script to ~110 MB of the
// 128 MB a Worker may use. Servers then ran out of room after a page or two
// and were replaced, so visitors kept waiting on a cold start.
//
// One is enough, wherever it is: from Dec 22 to 25 a dash in a comment in
// src/config/cron-jobs.ts kept the whole app at double size, so every server
// ran at ~132 MB. So our own entry file is bundled here too, without its
// comments, and wrangler gets nothing but plain characters.
//
// \u2014 means the same as — in regular expressions, strings and templates.
//
// Don't turn on wrangler's "minify" to save more: measured on this app, it
// made the first request about a second slower.
// ═══════════════════════════════════════════════════════════════════════════

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const FILES = [
  ".open-next/server-functions/default/handler.mjs",
  ".open-next/middleware/handler.mjs",
];

/** Source code with every non-ASCII character written as a \u escape. */
export function escapeNonAscii(source) {
  // A backslash right before the character ("\—") is a no-op escape; drop it,
  // or it would turn the \u into a literal backslash and "u2014".
  return source.replace(/(\\*)([^\x00-\x7f]+)/g, (_, slashes, chars) => {
    const kept = slashes.length % 2 ? slashes.slice(1) : slashes;
    let out = "";
    for (let i = 0; i < chars.length; i++) out += "\\u" + chars.charCodeAt(i).toString(16).padStart(4, "0");
    return kept + out;
  });
}

/** cloudflare/worker.ts and what it imports from src/, as plain ASCII. The app itself stays an import. */
export async function bundleEntry() {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../cloudflare/worker.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "esnext",
    minifyWhitespace: true, // drops comments
    external: ["../.open-next/worker.js"],
  });
  return escapeNonAscii(outputFiles[0].text);
}

async function main() {
  for (const file of FILES) {
    if (!existsSync(file)) {
      console.error(`[compact-worker] ${file} is missing. Run "npx opennextjs-cloudflare build" first.`);
      process.exit(1);
    }
    const before = readFileSync(file, "utf8");
    const after = escapeNonAscii(before);
    if (after !== before) writeFileSync(file, after);
    console.log(`[compact-worker] ${file}: ${after === before ? "already ASCII" : "escaped to ASCII"}`);
  }
  // Next to .open-next/worker.js, which it imports as ../.open-next/worker.js
  writeFileSync(".open-next/cloudflare-worker.mjs", await bundleEntry());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
