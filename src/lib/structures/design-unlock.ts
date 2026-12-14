// The public designer's paywall: designing is free; sharing a design or
// downloading its PDF is paid once per design. Client-safe.

/** The regular price of one design, shown struck through during a sale. */
export const DESIGN_UNLOCK_LIST_CENTS = 3900;
export const DESIGN_UNLOCK_LIST_PRICE = "$39";

/**
 * Limited-time sale price, or null for no sale. Set to null to end the sale:
 * checkout, pages, FAQ and JSON-LD all go back to the list price.
 */
export const DESIGN_UNLOCK_SALE_CENTS: number | null = 2500;

/** True while the sale is running. */
export const DESIGN_UNLOCK_SALE_ON = DESIGN_UNLOCK_SALE_CENTS !== null && DESIGN_UNLOCK_SALE_CENTS < DESIGN_UNLOCK_LIST_CENTS;

/** What checkout charges today. */
export const DESIGN_UNLOCK_CENTS = DESIGN_UNLOCK_SALE_ON ? (DESIGN_UNLOCK_SALE_CENTS as number) : DESIGN_UNLOCK_LIST_CENTS;
export const DESIGN_UNLOCK_PRICE = `$${DESIGN_UNLOCK_CENTS / 100}`;

/** Short tag shown beside the sale price. */
export const DESIGN_UNLOCK_SALE_TAG = "Limited-time sale";

/** The price for plain text (meta descriptions, FAQ, llms.txt), e.g. "$25 (on sale from $39)". */
export const DESIGN_UNLOCK_PRICE_TEXT = DESIGN_UNLOCK_SALE_ON
  ? `${DESIGN_UNLOCK_PRICE} (on sale from ${DESIGN_UNLOCK_LIST_PRICE})`
  : DESIGN_UNLOCK_PRICE;

/** What the unlock gets, said the same way everywhere */
export const DESIGN_UNLOCK_INCLUDES = [
  "The interactive 3D build guide, step by step",
  "Printable building plans: drawings, every step and the cut list",
  "The materials list priced at Home Depot, ready to shop",
  "A link to share the design, in 3D, with anyone",
] as const;
