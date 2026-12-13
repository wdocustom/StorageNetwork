// ═══════════════════════════════════════════════════════════════════════════
// LADDER JIG PLANS — retail product (client-safe constants)
//
// The ladder building jig installers buy on /dashboard/guides, sold to DIY
// customers too. The retail edition marks rail positions for 2×4-rail
// construction (the DIY plan standard). Owners of a tote organizer plan get
// it at TOTE_OWNER price; the server verifies ownership before discounting.
// ═══════════════════════════════════════════════════════════════════════════

export const LADDER_JIG_PLAN_ID = "ladder-jig";

/** Cents */
export const LADDER_JIG_PRICE = 900;
export const LADDER_JIG_OWNER_PRICE = 500;

export const LADDER_JIG_NAME = "Ladder Building Jig";
export const LADDER_JIG_TAGLINE = "Build every ladder frame square, fast, and identical.";
export const LADDER_JIG_INCLUDES = [
  "Cut list and materials for a 37\" × 96\" OSB jig — one sheet of OSB and three 2×4s",
  "Rail lines marked for the 2×4-rail plans — 16\" between rail tops",
  "Step-by-step build, plus how to use it on every ladder",
] as const;

/**
 * The jig's page: the offer, the Stripe return and the purchased guide
 * (?token=). It was /plans/jig, which redirects here with its query, so
 * links in old emails and in-flight checkouts still land.
 */
export const LADDER_JIG_PATH = "/plans/tote-racks/ladder-jig";

/** Link to the jig offer, discounted when `ownerToken` is a tote plan owner's token. */
export function ladderJigHref(ownerToken?: string | null): string {
  return ownerToken ? `${LADDER_JIG_PATH}?owner=${encodeURIComponent(ownerToken)}` : LADDER_JIG_PATH;
}
