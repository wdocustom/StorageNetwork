import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import { INTRO_OFFER, MAX_MARKETING_MONTHLY_CENTS, MAX_MARKETING_TRIAL_DAYS, PER_BOOKING_FEE_PERCENT, TOTES_ADDON_PRICE_CENTS, TOTE_BUSINESS_PLANS, feePercent, formatCents, introCents } from "@/lib/tote-business";
import { parseStage } from "@/lib/rentals-fit";
import FitCheck, { type FitPrices } from "./FitCheck";

// /rentals/fit — the 20-second check for tote rental operators (logic and
// copy in src/lib/rentals-fit.ts). ?stage=1|2|3-volume|3-network opens a
// result directly, for outreach links.

export const revalidate = 300;

const TITLE = "Which stage is your tote rental business in? | Storage Network";
const DESCRIPTION = "Four quick questions, then a side-by-side look at basic tools and one connected platform for your stage: booking, damage protection, tote tracking and local demand.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/rentals/fit" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/rentals/fit", type: "website", siteName: "Storage Network", locale: "en_US" },
};

const dollars = (c: number) => formatCents(c).replace(/\.00$/, "");

export default async function RentalsFitPage({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const [{ stage }, spotsLeft] = await Promise.all([searchParams, introSpotsLeftCached().catch(() => 0)]);
  const offer = spotsLeft > 0;
  const own = TOTE_BUSINESS_PLANS.own_brand.priceCents;
  const city = TOTE_BUSINESS_PLANS.network.priceCents;
  const prices: FitPrices = {
    offer,
    spotsLeft,
    introPercent: INTRO_OFFER.percentOff,
    introMonths: INTRO_OFFER.months,
    feeNow: feePercent(offer),
    fee: PER_BOOKING_FEE_PERCENT,
    own: dollars(own),
    ownIntro: formatCents(introCents(own)),
    city: dollars(city),
    cityIntro: formatCents(introCents(city)),
    toteManager: formatCents(TOTES_ADDON_PRICE_CENTS),
    toteManagerIntro: formatCents(introCents(TOTES_ADDON_PRICE_CENTS)),
    max: dollars(MAX_MARKETING_MONTHLY_CENTS),
    maxFreeMonth: MAX_MARKETING_TRIAL_DAYS > 0,
  };

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-5xl px-4 pt-5">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/rentals" aria-label="Storage Network tote rentals">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <Link href="/login" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      <FitCheck initialStage={parseStage(stage)} prices={prices} />
    </div>
  );
}
