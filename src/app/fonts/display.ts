import localFont from "next/font/local";
import type { LookFont } from "@/lib/site-look";

// Headline typefaces for rental sites (all SIL OFL 1.1, Latin subsets,
// self-hosted like ./legible.ts). None is preloaded: a visitor's browser only
// downloads the one its site uses.
const slab = localFont({ src: "./alfa-slab-one-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const chunky = localFont({ src: "./titan-one-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const retro = localFont({ src: "./shrikhand-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const storybook = localFont({ src: "./caprasimo-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const racing = localFont({ src: "./racing-sans-one-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const poster = localFont({ src: "./anton-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const classic = localFont({ src: "./young-serif-latin-400-normal.woff2", preload: false, display: "swap", adjustFontFallback: false });
const modern = localFont({ src: "./unbounded-latin-wght-normal.woff2", weight: "200 900", preload: false, display: "swap", adjustFontFallback: false });
const network = localFont({ src: "./big-shoulders-display-latin-wght-normal.woff2", weight: "100 900", preload: false, display: "swap", adjustFontFallback: false });

const FACES = { slab, chunky, retro, storybook, racing, poster, classic, modern, network } satisfies Record<LookFont, { style: { fontFamily: string } }>;

export const displayFamily = (font: LookFont): string => FACES[font].style.fontFamily;
