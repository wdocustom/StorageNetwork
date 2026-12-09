// ═══════════════════════════════════════════════════════════════════════════
// The shed and coop designer add-on for installers: price and intro offer.
// One place for the numbers the offer page, the tile and checkout show.
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

export const DESIGNER_ADDON = {
  /** Monthly price, cents */
  priceCents: 7900,
  /** An installer's first subscription: this much off for this many months */
  intro: { percentOff: 50, months: 3 },
} as const;

export const designerIntroPriceCents = Math.round(DESIGNER_ADDON.priceCents * (1 - DESIGNER_ADDON.intro.percentOff / 100));

export const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Stripe statuses that keep the designer open (past_due: Stripe is retrying the card) */
export const designerSubscriptionOpen = (status: string | null | undefined) => status === "active" || status === "trialing" || status === "past_due";
