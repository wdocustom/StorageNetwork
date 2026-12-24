import { addBillingMonths, billDay } from "@/lib/plan-bill";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS } from "@/lib/tote-business";

// Moving a Leads Only client up to MAX with Marketing: the offer anyone gets
// (first month half off, or the months agreed with them), less what's unused of the month they already paid for.
// Rules only (max-move-up.test.ts); src/lib/server/max-move-up.ts does it.

export interface MoveUpPrice {
  /** What they already paid that hasn't been used yet */
  creditCents: number;
  /** Charged when they switch */
  dueCents: number;
  /** A month at half off */
  halfCents: number;
  /** Months at half off, this one included */
  months: number;
}

/** `start`/`end`: the paid month, in seconds */
export function moveUpPrice(paidCents: number, start: number, end: number, now: number, months = 1): MoveUpPrice {
  const first = Math.round((MAX_MARKETING_MONTHLY_CENTS * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100);
  const left = end > start ? Math.min(1, Math.max(0, (end - now) / (end - start))) : 0;
  const creditCents = Math.min(first, Math.ceil(Math.max(0, paidCents) * left));
  return { creditCents, dueCents: first - creditCents, halfCents: first, months };
}

/** Every charge if they switch at `now` (seconds), through the first at the regular price */
export function moveUpCharges(p: MoveUpPrice, now: number): { label: string; cents: number }[] {
  return [
    { label: "Today", cents: p.dueCents },
    ...Array.from({ length: p.months }, (_, i) => ({
      label: billDay(new Date(addBillingMonths(now, i + 1) * 1000).toISOString()),
      cents: i + 1 < p.months ? p.halfCents : MAX_MARKETING_MONTHLY_CENTS,
    })),
  ];
}
