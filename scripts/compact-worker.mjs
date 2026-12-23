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
// \u2014 means the same as — in regular expressions, strings and templates.
//
// Don't turn on wrangler's "minify" to save more: measured on this app, it
// made the first request about a second slower.
// ═══════════════════════════════════════════════════════════════════════════

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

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

function main() {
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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
