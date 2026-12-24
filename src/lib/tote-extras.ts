// Checkout extras: things a tote rental business sells on top of a package
// (an extra week, more totes, a dolly, out-of-town delivery…). Shared by the
// storefront (live total) and the server (the price actually charged).

export interface ToteExtra {
  /** Stable key, so a booking request can name it */
  id: string;
  name: string;
  price_cents: number;
  /** Most a customer can add (1 = a yes/no add-on) */
  max_qty: number;
  /** Each one extends the rental by this many days (an "extra week" is 7) */
  adds_days: number;
  /** Each one adds this many totes to the order */
  adds_totes: number;
  /** Each one takes this many of the business's dollies */
  adds_dollies: number;
  /** How many the business owns, when it keeps count (a hand truck). Never limits a booking: see lib/tote-gear */
  stock?: number;
}

export const EXTRA_LIMITS = { maxExtras: 10, maxQty: 20, maxPriceCents: 200_000, maxAddsDays: 30, maxAddsTotes: 100, maxAddsDollies: 20, maxStock: 1000 };

/** Ready-made extras a business can add with one tap. */
export const EXTRA_SUGGESTIONS: Omit<ToteExtra, "id">[] = [
  { name: "Extra week", price_cents: 4900, max_qty: 4, adds_days: 7, adds_totes: 0, adds_dollies: 0 },
  { name: "10 more totes", price_cents: 4900, max_qty: 5, adds_days: 0, adds_totes: 10, adds_dollies: 0 },
  { name: "Dolly", price_cents: 1500, max_qty: 4, adds_days: 0, adds_totes: 0, adds_dollies: 1 },
  { name: "Out-of-town delivery", price_cents: 10000, max_qty: 1, adds_days: 0, adds_totes: 0, adds_dollies: 0 },
];

const int = (v: unknown, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export function extraId(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "extra";
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

/** Checked extras as saved by a business, or null with the first problem. */
export function normalizeExtras(raw: unknown): { ok: true; extras: ToteExtra[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Something went wrong." };
  if (raw.length > EXTRA_LIMITS.maxExtras) return { ok: false, error: `Up to ${EXTRA_LIMITS.maxExtras} extras.` };
  const out: ToteExtra[] = [];
  const ids = new Set<string>();
  for (const [i, r] of raw.entries()) {
    const x = (r ?? {}) as Record<string, unknown>;
    const name = String(x.name ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
    if (!name) return { ok: false, error: `Extra ${i + 1} needs a name.` };
    const price = int(x.price_cents, 0, EXTRA_LIMITS.maxPriceCents);
    if (price === null) return { ok: false, error: `${name}: enter a price.` };
    const maxQty = int(x.max_qty ?? 1, 1, EXTRA_LIMITS.maxQty);
    if (maxQty === null) return { ok: false, error: `${name}: customers can add 1–${EXTRA_LIMITS.maxQty}.` };
    const addsDays = int(x.adds_days ?? 0, 0, EXTRA_LIMITS.maxAddsDays);
    const addsTotes = int(x.adds_totes ?? 0, 0, EXTRA_LIMITS.maxAddsTotes);
    const addsDollies = int(x.adds_dollies ?? 0, 0, EXTRA_LIMITS.maxAddsDollies);
    if (addsDays === null || addsTotes === null || addsDollies === null) return { ok: false, error: `${name}: check the days, totes or dollies it adds.` };
    const counted = x.stock !== undefined && x.stock !== null && x.stock !== "";
    const stock = counted ? int(x.stock, 0, EXTRA_LIMITS.maxStock) : null;
    if (counted && stock === null) return { ok: false, error: `${name}: how many you own must be 0–${EXTRA_LIMITS.maxStock.toLocaleString("en-US")}, or blank.` };
    const given = typeof x.id === "string" && /^[a-z0-9-]{1,30}$/.test(x.id) && !ids.has(x.id) ? x.id : extraId(name, ids);
    ids.add(given);
    out.push({ id: given, name, price_cents: price, max_qty: maxQty, adds_days: addsDays, adds_totes: addsTotes, adds_dollies: addsDollies, ...(stock !== null ? { stock } : {}) });
  }
  return { ok: true, extras: out };
}

/** Saved extras, tolerating anything malformed (it's just left out). */
export function readExtras(raw: unknown): ToteExtra[] {
  const r = normalizeExtras(Array.isArray(raw) ? raw : []);
  return r.ok ? r.extras : [];
}

export interface PricedBooking {
  lines: { id: string; name: string; unit_cents: number; qty: number }[];
  extrasCents: number;
  totalCents: number;
  totes: number;
  dollies: number;
  days: number;
}

/** What a package + chosen extras comes to. Unknown extras and quantities over the max are ignored/capped. */
export function priceBooking(
  base: { price_cents: number; tote_count: number; dolly_count?: number | null; duration_days: number },
  extras: ToteExtra[],
  picks: Record<string, number> | undefined,
): PricedBooking {
  const lines: PricedBooking["lines"] = [];
  let totes = base.tote_count;
  let dollies = base.dolly_count ?? 0;
  let days = base.duration_days;
  for (const x of extras) {
    const qty = Math.min(x.max_qty, Math.max(0, Math.floor(Number(picks?.[x.id] ?? 0)) || 0));
    if (!qty) continue;
    lines.push({ id: x.id, name: x.name, unit_cents: x.price_cents, qty });
    totes += x.adds_totes * qty;
    dollies += x.adds_dollies * qty;
    days += x.adds_days * qty;
  }
  const extrasCents = lines.reduce((s, l) => s + l.unit_cents * l.qty, 0);
  return { lines, extrasCents, totalCents: base.price_cents + extrasCents, totes, dollies, days };
}
