// ═══════════════════════════════════════════════════════════════════════════
// Redirects for the DIY plans' old URLs (read by next.config.mjs)
//
// Plain JavaScript so next.config can import it. catalog.test.ts checks
// PLAN_PAGE_REDIRECTS against every catalog item's legacyPaths, so a plan
// that moves can't lose its old address. The query string always goes
// along: tokens in emailed links (?token=), Stripe returns (?session_id=)
// and ad parameters keep working.
// ═══════════════════════════════════════════════════════════════════════════

/** The tote rack designer (was /plans) */
export const TOTE_RACKS = "/plans/tote-racks";

/** Click ids ad networks add to an ad's link: an ad to /plans opens the tote designer */
export const AD_CLICK_PARAMS = [
  "fbclid", // Meta (Facebook, Instagram)
  "gclid", "gbraid", "wbraid", "dclid", // Google Ads, Google iOS app campaigns, Display & Video
  "ttclid", // TikTok
  "msclkid", // Microsoft (Bing)
  "twclid", // X (Twitter)
  "li_fat_id", // LinkedIn
  "epik", // Pinterest
  "ScCid", // Snapchat
  "rdt_cid", // Reddit
];

/** Query params the tote designer reads, ad click ids and campaign tags: /plans with any of them opens the designer */
export const TOTE_LINK_PARAMS = [
  "design", "name", "config", "member", "ref", "promo", "offer", "pay", "cancelled", "pemail", "friend",
  ...AD_CLICK_PARAMS,
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
];

/** A plan's old page → its catalog page (permanent) */
export const PLAN_PAGE_REDIRECTS = [
  { source: "/plans/jig", destination: "/plans/tote-racks/ladder-jig" },
  { source: "/plans/adirondack-chair", destination: "/plans/outdoor/adirondack-chair" },
];

/**
 * Ads and links for something other than tote racks, tagged like any ad: they
 * open that product's page, not the tote designer. Two ways to say so:
 *   ?for=shed (coop, chair)          on the ad's link; works with any tags.
 *     Facebook fills utm_campaign with the campaign's number, so its ads
 *     need this one.
 *   a utm_campaign or utm_content that starts with the word: "shed-spring",
 *     "Coops | video 2". Only at the start: "clean-out-your-shed" is a tote ad.
 */
export const LANDING_PAGES = [
  { word: "shed", destination: "/plans/sheds-and-coops/sheds" },
  { word: "coop", destination: "/plans/sheds-and-coops/chicken-coops" },
  { word: "chair", destination: "/plans/outdoor/adirondack-chair" },
];

/** "shed" → [sS][hH][eE][dD]: Next.js matches query values case-sensitively */
const anyCase = (word) => [...word].map((c) => `[${c}${c.toUpperCase()}]`).join("");

function landingRedirects() {
  return LANDING_PAGES.flatMap(({ word, destination }) => {
    const starts = `${anyCase(word)}[sS]?([^a-zA-Z].*)?`;
    return [
      { key: "for", value: `${anyCase(word)}[sS]?` },
      { key: "utm_campaign", value: starts },
      { key: "utm_content", value: starts },
    ].map((q) => ({
      source: "/plans",
      has: [{ type: "query", ...q }],
      // A link that carries a tote design is for that design, whatever its campaign
      missing: [{ type: "query", key: "design" }],
      destination,
      permanent: false,
    }));
  });
}

/** Every redirect for the plans area, in the order Next.js should try them */
export function planRedirects() {
  return [
    { source: "/plans/checkout", destination: TOTE_RACKS, permanent: true },
    // Addresses people type or guess
    { source: "/tote-rack", destination: TOTE_RACKS, permanent: true },
    { source: "/tote-racks", destination: TOTE_RACKS, permanent: true },
    { source: "/plans/ladder-jig", destination: "/plans/tote-racks/ladder-jig", permanent: true },
    // The old giveaway's rules page (emails, the old footer)
    { source: "/refund-rules", destination: "/legal/refunds", permanent: true },
    // Shed, coop and chair ads first: the tote rules below catch every tagged link
    ...landingRedirects(),
    // /plans was the tote rack designer: links to it with a design, an offer
    // or an ad's click id still open the designer (temporary: ad URLs move
    // to /plans/tote-racks). Bare /plans is the plans hub.
    ...TOTE_LINK_PARAMS.map((key) => ({ source: "/plans", has: [{ type: "query", key }], destination: TOTE_RACKS, permanent: false })),
    ...PLAN_PAGE_REDIRECTS.map((r) => ({ ...r, permanent: true })),
    // The sheds & coops pages moved under /plans; their installer side is /pro
    { source: "/sheds-and-coops", has: [{ type: "query", key: "for", value: "installer" }], destination: "/pro", permanent: true },
    { source: "/sheds-and-coops", destination: "/plans/sheds-and-coops", permanent: true },
    { source: "/sheds-and-coops/sheds", destination: "/plans/sheds-and-coops/sheds", permanent: true },
    { source: "/sheds-and-coops/chicken-coops", destination: "/plans/sheds-and-coops/chicken-coops", permanent: true },
  ];
}
