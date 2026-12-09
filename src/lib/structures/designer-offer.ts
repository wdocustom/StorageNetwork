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

/** How it goes for an installer, said the same way on the offer and the landing page */
export const DESIGNER_STEPS = [
  { title: "Design it with your customer", text: "Size, roof, doors, windows, siding and colors in 3D. For coops, say how many hens: nests, roosts and vents size themselves." },
  { title: "Save it with your price", text: "Add the customer and your price for the build. The materials list, priced at Home Depot, shows what it takes." },
  { title: "Send the link", text: "Text or email it. The customer turns the design in 3D and sees what's included, your price and the deposit." },
  { title: "Get booked", text: "They pick a date and pay your deposit, and the job lands in your jobs like every other booking." },
];
