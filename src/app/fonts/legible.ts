import localFont from "next/font/local";

// Atkinson Hyperlegible Next (SIL OFL 1.1, see ./OFL.txt), self-hosted.
// It used to come from next/font/google, which downloads the font at build
// time: when Google answered a cold-cache Cloudflare build with a font URL
// next/font couldn't parse, the production build failed. Serving the file
// from the repo takes Google out of the build. One variable file (Latin
// subset, the one the pages used) covers every weight.
export const legible = localFont({
  src: "./AtkinsonHyperlegibleNext-latin.woff2",
  weight: "200 800",
  display: "swap",
  adjustFontFallback: false,
});
