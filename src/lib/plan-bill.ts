// What a rental business pays Storage Network, in one shape for the owner's
// billing card, a Leads Only client's page and the admin list. Built from the
// Stripe subscription (src/lib/server/plan-bill.ts), so a discount and the day
// it ends are what Stripe will really charge. Rules only (plan-bill.test.ts).

export type BillKind = "free" | "promo" | "full" | "past_due" | "ending" | "canceled" | "none" | "network" | "unknown";

export interface Charge {
  at: string;
  cents: number;
}

export interface PlanBill {
  plan: string;
  kind: BillKind;
  /** The regular price */
  fullCents: number | null;
  per: "month" | "year";
  /** 50 = half off; null when it's another kind of discount */
  percentOff: number | null;
  lastPaid: Charge | null;
  /** The next charges, up to the first at the regular price */
  upcoming: Charge[];
  /** First charge at the regular price; null when the discount has no end */
  fullFrom: string | null;
  /** When it stops, if they canceled */
  endsAt: string | null;
  /** Not started, or a deal waiting: said in words */
  offer: string | null;
}

/** The parts of a Stripe subscription this needs */
export interface SubLike {
  status: string;
  cancel_at_period_end: boolean;
  cancel_at?: number | null;
  billing_cycle_anchor: number;
  items: { data: { quantity?: number; current_period_start: number; current_period_end: number; price: { unit_amount: number | null; recurring?: { interval?: string } | null } }[] };
  discounts: (string | { end: number | null; source: { coupon: string | null | { percent_off: number | null; amount_off: number | null; duration: string } } })[];
  latest_invoice: string | null | { amount_paid: number; total: number; subtotal: number; created: number; status?: string | null };
}

/** `n` months on, on the billing day (or the month's last day) */
export function addBillingMonths(from: number, n: number, day = new Date(from * 1000).getUTCDate()): number {
  const d = new Date(from * 1000);
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(d.getUTCFullYear(), m + 1, 0)).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), m, Math.min(day, last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) / 1000;
}

const iso = (s: number) => new Date(s * 1000).toISOString();
// A discount and its first charge start seconds apart, so one that ends right
// at a renewal has ended
const EDGE = 120;

/** What a charge at time `t` comes to with the discounts that still apply */
function chargeAt(full: number, discounts: SubLike["discounts"], t: number): { cents: number; percent: number | null } {
  let cents = full;
  let percent: number | null = null;
  for (const d of discounts) {
    if (typeof d === "string") continue;
    const c = d.source.coupon;
    // "once" was used on the charge it came with
    if (!c || typeof c === "string" || c.duration === "once" || (d.end !== null && d.end - t <= EDGE)) continue;
    if (c.percent_off) {
      cents -= Math.round((cents * c.percent_off) / 100);
      percent = c.percent_off;
    } else if (c.amount_off) cents -= c.amount_off;
  }
  return { cents: Math.max(0, cents), percent };
}

export function billFromSubscription(plan: string, sub: SubLike): PlanBill {
  const item = sub.items.data[0];
  const full = (item?.price.unit_amount ?? 0) * (item?.quantity ?? 1);
  const per = item?.price.recurring?.interval === "year" ? ("year" as const) : ("month" as const);
  const inv = sub.latest_invoice && typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
  const base: PlanBill = {
    plan, kind: "full", fullCents: full, per, percentOff: null,
    lastPaid: inv && inv.status !== "open" && inv.status !== "draft" ? { at: iso(inv.created), cents: inv.amount_paid } : null,
    upcoming: [], fullFrom: null, endsAt: null, offer: null,
  };
  if (!item || sub.status === "canceled" || sub.status === "incomplete_expired") return { ...base, kind: "canceled" };
  if (sub.status === "incomplete" || sub.status === "paused") return { ...base, kind: "none" };
  if (sub.cancel_at_period_end || sub.cancel_at) return { ...base, kind: "ending", endsAt: iso(sub.cancel_at ?? item.current_period_end) };

  const day = new Date(sub.billing_cycle_anchor * 1000).getUTCDate();
  let percentOff: number | null = null;
  for (let k = 0; k <= 12; k++) {
    const t = addBillingMonths(item.current_period_end, k * (per === "year" ? 12 : 1), day);
    const c = chargeAt(full, sub.discounts, t);
    base.upcoming.push({ at: iso(t), cents: c.cents });
    if (k === 0) percentOff = c.percent;
    if (c.cents >= full) {
      base.fullFrom = iso(t);
      break;
    }
  }
  // No end in sight: one line says it
  if (!base.fullFrom) base.upcoming.length = 1;
  if (sub.status === "past_due" || sub.status === "unpaid") return { ...base, kind: "past_due", percentOff };
  const thisMonth = !!inv && inv.subtotal > 0 && inv.total < inv.subtotal && inv.created >= item.current_period_start - EDGE;
  if (percentOff === null && thisMonth && Math.abs(inv!.total / inv!.subtotal - 0.5) < 0.001) percentOff = 50;
  if (base.upcoming[0].cents < full || thisMonth) return { ...base, kind: "promo", percentOff };
  return base;
}

export const billMoney = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const billDay = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });

/** The short label and the sentence that goes with it */
export function billWords(b: PlanBill): { badge: string; tone: "good" | "promo" | "bad" | "quiet"; line: string } {
  const price = b.fullCents === null ? "" : `${billMoney(b.fullCents)}/${b.per}`;
  switch (b.kind) {
    case "free":
      return { badge: "Free", tone: "good", line: "No charge, and no end date." };
    case "network":
      return { badge: "Network pays", tone: "good", line: "The network pays for this plan." };
    case "promo": {
      const badge = b.percentOff === 50 ? "Half off" : b.percentOff ? `${b.percentOff}% off` : "Discounted";
      const next = b.upcoming[0];
      if (!b.fullFrom) return { badge, tone: "promo", line: `${billMoney(next.cents)}/${b.per}, with no end date. The regular price is ${price}.` };
      if (next.cents >= (b.fullCents ?? 0)) return { badge, tone: "promo", line: `This ${b.per} is discounted. ${price} starts ${billDay(b.fullFrom)}.` };
      return { badge, tone: "promo", line: `${billMoney(next.cents)}/${b.per} for now. ${price} starts ${billDay(b.fullFrom)}.` };
    }
    case "past_due":
      return { badge: "Payment failed", tone: "bad", line: `The last ${price} payment didn't go through.` };
    case "ending":
      return { badge: "Canceled", tone: "quiet", line: `Stays on until ${billDay(b.endsAt!)}, with no more charges.` };
    case "canceled":
      return { badge: "Canceled", tone: "quiet", line: "No plan and no charges." };
    case "none":
      return { badge: "Not started", tone: "quiet", line: price ? `Not paying yet. The plan is ${price}.` : "Not paying yet." };
    case "unknown":
      return { badge: "Couldn't check", tone: "quiet", line: "Stripe didn't answer. Refresh to try again." };
    default:
      return { badge: price, tone: "good", line: b.upcoming[0] ? `Regular price. Next charge ${billDay(b.upcoming[0].at)}.` : "Regular price." };
  }
}
