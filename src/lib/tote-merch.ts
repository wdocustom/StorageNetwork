// A business's merch (shirts, hoodies, hats) shown on its storefront. For
// now customers order the way the business says (email, an order form);
// paying and printing through a supplier comes later.

export interface ToteMerchItem {
  name: string;
  price_cents: number;
}

export interface ToteMerch {
  /** Section title, e.g. "Boss Drip" */
  title: string;
  /** A line about it */
  blurb: string | null;
  items: ToteMerchItem[];
  /** How to order, e.g. "Email your order to …" */
  how_to_order: string | null;
  /** Where to order: an email address or a link (an order form) */
  order_email: string | null;
  order_url: string | null;
  /** A photo of it being worn */
  photo_url: string | null;
}

export const MERCH_LIMITS = { maxItems: 20, maxPriceCents: 100_000 };

const str = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  return s || null;
};
const url = (v: unknown): string | null => {
  const s = str(v, 500);
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : null;
};

// The site's image policy (img-src in the CSP) only loads pictures from our
// own storage, so a photo hotlinked from anywhere else would show broken:
// only uploaded photos are shown.
const photoUrl = (v: unknown): string | null => {
  const s = url(v);
  return s && /^https:\/\/[a-z0-9-]+\.supabase\.co\//i.test(s) ? s : null;
};

/** Stored merch, cleaned; null when there's nothing to show. */
export function readMerch(raw: unknown): ToteMerch | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .map((i: { name?: unknown; price_cents?: unknown }) => ({ name: str(i?.name, 60), price_cents: Math.round(Number(i?.price_cents)) }))
    .filter((i): i is ToteMerchItem => !!i.name && Number.isFinite(i.price_cents) && i.price_cents > 0 && i.price_cents <= MERCH_LIMITS.maxPriceCents)
    .slice(0, MERCH_LIMITS.maxItems);
  if (!items.length) return null;
  const email = str(r.order_email, 200);
  return {
    title: str(r.title, 60) ?? "Merch",
    blurb: str(r.blurb, 300),
    items,
    how_to_order: str(r.how_to_order, 600),
    order_email: email && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ? email : null,
    order_url: url(r.order_url),
    photo_url: photoUrl(r.photo_url),
  };
}
