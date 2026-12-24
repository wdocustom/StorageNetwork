import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS } from "@/lib/tote-business";

// Moving an outside MAX Marketing client ("Just the marketing") up to MAX with
// Marketing: the same offer anyone gets (first month half off, then the
// monthly price), less what's unused of the month they already paid for.
// Rules only (max-move-up.test.ts); src/lib/server/max-move-up.ts does it.

export interface MoveUpPrice {
  /** What they already paid that hasn't been used yet */
  creditCents: number;
  /** Charged when they switch */
  dueCents: number;
  /** Taken off the first month's full price to get there */
  offCents: number;
}

/** `start`/`end`: the paid month, in seconds */
export function moveUpPrice(paidCents: number, start: number, end: number, now: number): MoveUpPrice {
  const first = Math.round((MAX_MARKETING_MONTHLY_CENTS * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100);
  const left = end > start ? Math.min(1, Math.max(0, (end - now) / (end - start))) : 0;
  const creditCents = Math.min(first, Math.ceil(Math.max(0, paidCents) * left));
  return { creditCents, dueCents: first - creditCents, offCents: MAX_MARKETING_MONTHLY_CENTS - first + creditCents };
}
