import { MAX_CLIENT_MONTHLY_CENTS } from "@/lib/max-clients";
import { MAX_MARKETING_MONTHLY_CENTS, TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";

// Why MAX with Marketing is the best value: what its two halves cost as
// separate plans, next to its price, at regular monthly prices.

const usd = (c: number) => formatCents(c).replace(/\.00$/, "");
const SITE = TOTE_BUSINESS_PLANS.own_brand.priceCents;
const FIND = MAX_CLIENT_MONTHLY_CENTS;
const APART = SITE + FIND;
const MAX = MAX_MARKETING_MONTHLY_CENTS;

/** How many bookings at this price cover a month of MAX with Marketing */
export const bookingsToCover = (priceCents: number) => Math.ceil(MAX / priceCents);

export default function MaxValue() {
  const w = (c: number) => `${(c / APART) * 100}%`;
  return (
    <div>
      <p className="text-lg font-bold">Bought as two plans</p>
      <div className="mt-2 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 gap-1">
          <div className="flex min-h-[92px] flex-col justify-center rounded-l-xl bg-white/[0.14] p-3 sm:p-4" style={{ width: w(SITE) }}>
            <span className="text-2xl font-extrabold leading-none tabular-nums">{usd(SITE)}</span>
            <span className="mt-1.5 text-sm font-semibold leading-tight sm:text-base">Booking site</span>
          </div>
          <div className="flex min-h-[92px] flex-col justify-center rounded-r-xl bg-white/[0.14] p-3 sm:p-4" style={{ width: w(FIND) }}>
            <span className="text-2xl font-extrabold leading-none tabular-nums">{usd(FIND)}</span>
            <span className="mt-1.5 text-sm font-semibold leading-tight sm:text-base">We find and talk with customers</span>
          </div>
        </div>
        <s className="w-[74px] shrink-0 text-right text-2xl font-extrabold tabular-nums text-[#C3CEDD] sm:w-[110px] sm:text-4xl">{usd(APART)}</s>
      </div>
      <p className="mt-5 text-lg font-bold">MAX with Marketing</p>
      <div className="mt-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-[92px] items-center rounded-xl bg-[#FFC42E] p-4 text-xl font-extrabold leading-tight text-[#0E1A2B] sm:text-2xl" style={{ width: w(MAX) }}>
            Both, working together
          </div>
        </div>
        <span className="w-[74px] shrink-0 text-right text-2xl font-extrabold tabular-nums text-[#FFC42E] sm:w-[110px] sm:text-4xl">{usd(MAX)}</span>
      </div>
      <p className="mt-3 text-base text-[#C3CEDD]">Regular monthly prices.</p>
    </div>
  );
}
