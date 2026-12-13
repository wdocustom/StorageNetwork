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

/** Every redirect for the plans area, in the order Next.js should try them */
export function planRedirects() {
  return [
    { source: "/plans/checkout", destination: TOTE_RACKS, permanent: true },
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
