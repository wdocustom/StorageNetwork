// Delivery/pickup time windows and discount codes for tote rental bookings.
// Shared by the dashboard, the storefront (live total) and the server (what's
// actually charged).

export const WINDOW_LIMITS = { max: 8, maxLen: 40 };
export const WINDOW_SUGGESTIONS = ["8–11 AM", "11 AM–2 PM", "2–5 PM", "5–8 PM"];

/** A business's time windows, tidied; or the first problem. */
export function normalizeWindows(raw: unknown): { ok: true; windows: string[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Something went wrong." };
  const out: string[] = [];
  for (const r of raw) {
    const w = String(r ?? "").replace(/\s+/g, " ").trim();
    if (!w) continue;
    if (w.length > WINDOW_LIMITS.maxLen) return { ok: false, error: `"${w.slice(0, 20)}…" is too long. Keep windows short, like "8–11 AM".` };
    if (!out.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  if (out.length > WINDOW_LIMITS.max) return { ok: false, error: `Up to ${WINDOW_LIMITS.max} time windows.` };
  return { ok: true, windows: out };
}

export interface ToteDiscount {
  id: string;
  code: string;
  percent_off: number | null;
  amount_off_cents: number | null;
  max_uses: number | null;
  expires_on: string | null;
  active: boolean;
  /** Bookings that used it (filled in for the owner's list) */
  uses?: number;
}

export const CODE_RE = /^[A-Z0-9-]{3,30}$/;

/** Upper-cased, spaces dropped: "spring 20" → "SPRING20". */
export function cleanCode(raw: unknown): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .slice(0, 30);
}

/** "20% off" / "$25 off" */
export function discountLabel(d: Pick<ToteDiscount, "percent_off" | "amount_off_cents">): string {
  if (d.percent_off) return `${d.percent_off}% off`;
  const c = d.amount_off_cents ?? 0;
  return `$${(c / 100).toFixed(c % 100 ? 2 : 0)} off`;
}

/** A booking can't be discounted below this (card payments need a minimum). */
export const MIN_TOTAL_CENTS = 100;

/** Cents off a total. Never takes a booking below MIN_TOTAL_CENTS. */
export function discountCents(d: Pick<ToteDiscount, "percent_off" | "amount_off_cents">, totalCents: number): number {
  const raw = d.percent_off ? Math.round((totalCents * d.percent_off) / 100) : (d.amount_off_cents ?? 0);
  return Math.max(0, Math.min(raw, totalCents - MIN_TOTAL_CENTS));
}

/** Why a code can't be used today (null: it can). */
export function discountProblem(d: Pick<ToteDiscount, "active" | "expires_on" | "max_uses">, uses: number, today: string): string | null {
  if (!d.active) return "That code isn't active.";
  if (d.expires_on && d.expires_on < today) return "That code has expired.";
  if (d.max_uses !== null && uses >= d.max_uses) return "That code has been used up.";
  return null;
}
