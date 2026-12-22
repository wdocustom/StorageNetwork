import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import QRCode from "react-qr-code";
import { legible } from "@/app/fonts/legible";
import { ldJson, rentalsPlatformJsonLd } from "@/lib/schema/tote-rentals";
import { INTRO_OFFER, INTRO_SPOTS, MAX_MARKETING_MONTHLY_CENTS, PER_BOOKING_FEE_PERCENT, PLAN_INCLUDES, STARTER_PACKAGES, TOTES_ADDON_PRICE_CENTS, TOTE_BUSINESS_PLANS, TOTE_RACK_ADDON, TOTE_UNIT_CENTS, feePercent, formatCents, introCents } from "@/lib/tote-business";
import { encodeToteSerial, formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import { Flyer, RentLabel, type KitBrand } from "./(authed)/kit/BrandingKit";
import AddressBuilder from "./AddressBuilder";
import StickyStart from "./StickyStart";
import EarningsSlider from "./EarningsSlider";
import Pyramid from "@/components/tote-blueprint/Pyramid";
import NetworkMap from "./NetworkMap";
import { getNetworkMarkets } from "@/lib/server/network-markets";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import { BLUEPRINT, BLUEPRINT_OFFER, BLUEPRINT_PRICE_CENTS, BLUEPRINT_STEPS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals — the promo video's story, as a page: we do the busywork, you
// deliver totes → it started in Omaha, the network now covers N markets
// (live, from installers) → demand is high → how it works, in 5 → starting
// at $89/mo → 50% off for the next N businesses (a real cap: INTRO_SPOTS)
// → your city could be next. Then the details: kit, earnings, write-off,
// tote manager, Blueprint, questions.
// ═══════════════════════════════════════════════════════════════════════════

const city = TOTE_BUSINESS_PLANS.network;
const own = TOTE_BUSINESS_PLANS.own_brand;
// The tote math (same as the earnings slider): the popular 30-tote package,
// one week, against one set of 30 totes.
const HOME = STARTER_PACKAGES[1];
const setCents = HOME.tote_count * TOTE_UNIT_CENTS;
const weekCents = HOME.pricing_tiers[0].price_cents;
const fromCents = Math.min(city.priceCents, own.priceCents);
// A sample label (top of the code space, far from any code issued soon)
const SAMPLE_CODE = encodeToteSerial(1_000_000_000);
const SAMPLE_BRAND: KitBrand = {
  plan: "network",
  name: "Storage Network Omaha",
  city: "Omaha",
  logoUrl: null,
  color: "#FFC42E",
  phone: null,
  bookingUrl: "https://omaha.storage-network.app",
};

// Re-render every 5 minutes: the intro spots left and the Blueprint's free
// offer (which ends on a date) stay current.
export const revalidate = 300;

const SHARE_TITLE = "Start a tote rental business | Storage Network";
// Link previews (Instagram, Facebook, iMessage…) show this, not the site's
// tote-rack default. The card image is ./opengraph-image.tsx.
const SHARE_DESCRIPTION = `We do the busywork, you deliver totes. Booking site, payments, scheduling and marketing handled. From ${formatCents(fromCents)}/mo, no contract, no setup fee.`;

export const metadata: Metadata = {
  title: SHARE_TITLE,
  description: `We do the busywork. You deliver totes. Start a tote rental business on Storage Network: booking site, payments, scheduling, emails and marketing handled. From ${formatCents(own.priceCents)}/month, no contract, no setup fee.`,
  alternates: { canonical: "/rentals" },
  openGraph: {
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    url: "/rentals",
    type: "website",
    siteName: "Storage Network",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
  },
};

const IN_THE_BOX = [
  "Your booking site, live today",
  "Card payments, straight to you",
  "Scheduling and customer emails, handled",
  "Featured on your city's main page",
  "Flyers, tote labels and QR codes",
  "Your brand, or ours",
];

type Cell = string | boolean;
const COMPARE: [string, Cell, Cell][] = [
  ["Your booking site", "yourcity.storage-network.app", "yourname.storage-network.app"],
  ["Name customers see", "Storage Network + your city", "Your business name"],
  ["Logo and colors", "Storage Network's", "Yours"],
  ["Link to your own website", false, true],
  ["Bookings, payments, dashboard", true, true],
  ...PLAN_INCLUDES.map((x): [string, Cell, Cell] => [x, true, true]),
];

/** "A website is the easy part": what keeps a booking page found, as short cards. */
const KEPT_FOUND: [string, string][] = [
  ["Featured from day one", "On your city's main page from the day you go live."],
  ["Marketing that runs itself", "Automated marketing reaches locals one step away from needing a rental."],
  ["Referrals", "We refer you to realtors and moving companies."],
  ["Your Google profile", "We set up your Google Business Profile with you, with your home address hidden."],
  ["Reviews after every pickup", "We ask each customer for a review once their totes are picked up."],
  ["Always up to date", "Your page shows your real prices and reviews, kept fresh."],
];

// What a deduction is worth: 22% federal bracket plus self-employment tax
// (15.3% on 92.35% of earnings) comes to about a third of each dollar.
const TAX_BACK = 1 / 3;
const afterTax = (cents: number) => Math.round((cents * (1 - TAX_BACK)) / 100) * 100;

const FAQ: [string, string][] = [
  ["What do I need to start?", "Totes and a vehicle. Everything else is here."],
  ["Who gets the money?", `You. Payments go to your own Stripe account. On a monthly plan we take no cut; with per-booking pricing we take ${PER_BOOKING_FEE_PERCENT}% of each booking instead of a monthly fee. Stripe's card fee applies either way.`],
  ["Is there a contract?", `No. ${formatCents(city.priceCents)} or ${formatCents(own.priceCents)} a month, or ${PER_BOOKING_FEE_PERCENT}% per booking with no monthly fee. Cancel from your dashboard. No setup fee.`],
  ["Can I switch between monthly and per booking?", "Yes, once every 3 months. Moving to per booking, your plan runs to the end of the month you've paid for."],
  [
    "Is it tax deductible?",
    "Yes. Your plan and the per-booking fee are business expenses, with no yearly cap. A deduction lowers your taxes rather than refunding the cost: at a 22% bracket plus self-employment tax, about a third comes back. Ask your tax pro what applies to you.",
  ],
  [
    "I run several locations. Can they share one brand?",
    "Yes. Start a network: invite each location with its own link, and each gets its own booking site and dashboard under your name and logo. You set your cut of each booking (a percent or a flat fee) and choose, per location, whether you pay its plan or it pays its own.",
  ],
  ["Can I set it up before paying?", "Yes. Build your site and preview it, then pick monthly or per-booking pricing when you're ready for bookings."],
];

/** "$119 → $59.50/month, first 3 months" (just "$119/month" once the offer's spots are gone) */
function IntroPrice({ cents, dark, offer }: { cents: number; dark?: boolean; offer: boolean }) {
  const muted = dark ? "text-[#C3CEDD]" : "text-[#56657B]";
  if (!offer) {
    return (
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[40px] font-extrabold leading-none tabular-nums">{formatCents(cents)}</span>
        <span className={`text-lg font-semibold ${muted}`}>/month</span>
      </span>
    );
  }
  return (
    <span className="block">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <s className={`text-2xl font-bold tabular-nums ${muted}`} aria-label={`was ${formatCents(cents)}`}>
          {formatCents(cents)}
        </s>
        <span className="text-[40px] font-extrabold leading-none tabular-nums">{formatCents(introCents(cents))}</span>
        <span className={`text-lg font-semibold ${muted}`}>/month</span>
      </span>
      <span className={`mt-1 block text-base font-semibold ${muted}`}>
        First {INTRO_OFFER.months} months, then {formatCents(cents)}
      </span>
    </span>
  );
}

function Mark({ v }: { v: Cell }) {
  if (v === true) return <Check className="h-6 w-6 text-[#0E1A2B]" aria-label="Included" />;
  if (v === false) return <Minus className="h-6 w-6 text-[#9AA7B8]" aria-label="Not included" />;
  return <span>{v}</span>;
}

const cta =
  "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const h2 = "text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]";
const lede = "mt-3 max-w-xl text-xl leading-relaxed";

export default async function RentalsSalesPage() {
  const blueprintFree = blueprintFreeForBusinesses();
  const [markets, spotsLeft] = await Promise.all([getNetworkMarkets().catch(() => []), introSpotsLeftCached()]);
  const offer = spotsLeft > 0;
  const steps: { lead: string; mark: string; sub: string; badge?: string }[] = [
    { lead: "We run the", mark: "back office", sub: "Booking site · payments · scheduling · emails" },
    { lead: "We market", mark: "your business", sub: "Featured on your city's main page from day one, plus automated marketing that reaches locals and refers you to realtors and movers" },
    {
      lead: blueprintFree ? "Free interactive" : "The interactive",
      mark: "Blueprint",
      sub: `${BLUEPRINT.length} levels · ${BLUEPRINT_STEPS.length} steps · local links for your city`,
      badge: blueprintFree ? BLUEPRINT_OFFER : undefined,
    },
    { lead: "Your brand", mark: "or ours", sub: "Keep your name and logo, or run on ours" },
    { lead: "You deliver", mark: "totes.", sub: "Bring the totes and a vehicle" },
  ];
  const faq: [string, string][] = [
    ...FAQ.slice(0, 3),
    [
      "What's the intro offer?",
      offer
        ? `The next ${spotsLeft} new businesses pay half for their first ${INTRO_OFFER.months} months: ${formatCents(introCents(city.priceCents))} or ${formatCents(introCents(own.priceCents))} a month, or ${feePercent(true)}% per booking. The tote manager is half price too. It's applied for you.`
        : `It was ${INTRO_OFFER.percentOff}% off the first ${INTRO_OFFER.months} months for our first ${INTRO_SPOTS} new businesses, and those spots are taken.`,
    ],
    ...FAQ.slice(3, -1),
    [
      "What's the Business Blueprint?",
      `Our step-by-step playbook for starting and growing a tote rental business: ${BLUEPRINT.length} levels, with local resources for your city. It's ${formatCents(BLUEPRINT_PRICE_CENTS)} on its own.${blueprintFree ? ` ${BLUEPRINT_OFFER}` : ""}`,
    ],
    ...FAQ.slice(-1),
  ];
  const schema = rentalsPlatformJsonLd({
    monthlyCents: [city.priceCents, own.priceCents],
    perBookingPercent: PER_BOOKING_FEE_PERCENT,
    faqs: faq.map(([q, a]) => ({ q, a })),
  });
  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      {/* The kit sheets are sized in inches; here they're previews */}
      <style>{`
        .kit-page { width: 8.5in; height: 11in; background: #fff; box-sizing: border-box; overflow: hidden; }
        .kit-label { box-sizing: border-box; overflow: hidden; background: #fff; }
      `}</style>

      {/* ── Hero: the box ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <div className="flex items-center gap-5">
              <Link href="/blueprint" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Blueprint
              </Link>
              <Link href="/login" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Sign in
              </Link>
              <Link href="/rentals/join" className="hidden rounded-xl bg-[#FFC42E] px-4 py-2.5 font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] sm:inline-flex">
                Start my business
              </Link>
            </div>
          </nav>

          <div className="mt-12 grid gap-12 lg:mt-16 lg:grid-cols-[1.1fr_1fr] lg:items-start">
            <div>
              <h1 className="text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-[66px]">
                We do the busywork.
                <span className="block text-[#FFC42E]">You deliver totes.</span>
              </h1>
              <p className={`${lede} text-[#C3CEDD]`}>Booking site, payments, scheduling, emails and marketing: handled. Bring the totes and a vehicle.</p>
              <p className="mt-4 max-w-xl text-lg font-bold leading-snug text-white">
                {offer
                  ? `From ${formatCents(fromCents)}/month. ${INTRO_OFFER.percentOff}% off your first ${INTRO_OFFER.months} months. Spots limited. No contract, no setup fee.`
                  : `From ${formatCents(fromCents)}/month. No contract, no setup fee.`}
              </p>
              <p className="mt-1 max-w-xl text-lg font-semibold leading-snug text-[#FFC42E]">Your booking page, featured on your city&apos;s main page from day one.</p>
              <AddressBuilder />
              <p className="mt-5 text-lg text-[#C3CEDD]">
                Already running rentals?{" "}
                <Link href="/rentals/fit" className="font-bold text-white underline underline-offset-4 hover:text-[#FFC42E]">
                  Take the 20-second check
                </Link>{" "}
                to see what changes for your stage. Happy with your own website and booking?{" "}
                <Link href="/max" className="font-bold text-white underline underline-offset-4 hover:text-[#FFC42E]">
                  Get just the customers
                </Link>
                .
              </p>
            </div>

            <figure className="rounded-2xl bg-white p-6 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] sm:p-8 lg:rotate-[1.2deg]">
              <div className="flex items-start justify-between gap-4 border-b-2 border-dashed border-[#C9D3E0] pb-4">
                <div>
                  <p className="text-sm font-semibold text-[#56657B]">Packing slip</p>
                  <p className="text-2xl font-extrabold leading-tight">Your tote rental business</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/Header_avatar_logo.png" alt="Storage Network" className="h-14 w-14 shrink-0 rounded-full" />
              </div>
              <ul className="mt-4 space-y-2.5">
                {IN_THE_BOX.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-lg leading-snug">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FFC42E]">
                      <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-5 rounded-xl bg-[#0E1A2B] p-4 text-white">
                <p className="font-bold">You bring</p>
                <p className="mt-1 text-lg text-[#C3CEDD]">Moving totes and a vehicle.</p>
              </div>
            </figure>
          </div>
        </div>
      </header>

      <main>
        {/* ── The network: started in Omaha, now N markets ── */}
        <section className="border-t border-[#2A3D5E] bg-[#0E1A2B] text-white" aria-labelledby="network">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.5fr] lg:items-center">
              <div>
                <h2 id="network" className={h2}>
                  {markets.length > 1 ? `${markets.length} markets and counting.` : "Built in Omaha. Growing fast."}
                </h2>
                <p className={`${lede} text-[#C3CEDD]`}>Storage Network started in Omaha. Today it covers the West, the Midwest and the East.</p>
              </div>
              {markets.length > 1 && <NetworkMap markets={markets} />}
            </div>
            {markets.length > 1 && (
              <ul className="mt-10 columns-2 gap-x-8 text-lg text-[#C3CEDD] sm:columns-3 lg:columns-5" aria-label="Markets covered">
                {markets.map((m, i) => (
                  <li key={`${m.name}-${m.state}`} className={`break-inside-avoid py-1 ${i === 0 ? "font-bold text-[#FFC42E]" : ""}`}>
                    {m.name}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-14 border-t border-[#2A3D5E] pt-10 sm:mt-20 sm:pt-14">
              <h2 className={h2}>Demand is high.</h2>
              <p className="mt-3 max-w-xl text-2xl font-bold leading-snug text-[#FFC42E]">Join us to cover more ground, here and in new cities.</p>
              <p className="mt-4 max-w-xl text-lg text-[#C3CEDD]">
                Automated marketing puts your booking page in front of locals getting ready to move, and refers you to realtors and movers. A set of{" "}
                {HOME.tote_count} totes costs about {formatCents(Math.round(setCents / 100) * 100)}; a {HOME.description.toLowerCase()} package rents for{" "}
                <strong className="text-white">{formatCents(weekCents)} a week</strong> at our starter prices, and you set your own.
              </p>
            </div>
          </div>
        </section>

        {/* ── How it works, in 5 ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="how">
          <h2 id="how" className={h2}>
            How it works
          </h2>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((st, i) => (
              <li key={st.mark} className="rounded-2xl bg-white p-6 shadow-[0_18px_40px_-22px_rgba(14,26,43,0.45)] ring-1 ring-[#DCE3EC]">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0E1A2B] text-lg font-extrabold text-[#FFC42E] tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <p className="mt-4 text-[28px] font-extrabold leading-[1.15]">
                  {st.lead}
                  <br />
                  <span className="box-decoration-clone rounded-md bg-[#FFC42E] px-1.5">{st.mark}</span>
                </p>
                <p className="mt-3 text-base text-[#3F5068]">{st.sub}</p>
                {st.badge && <p className="mt-2 text-base font-bold">{st.badge}</p>}
              </li>
            ))}
            <li className="flex flex-col justify-center rounded-2xl bg-[#0E1A2B] p-6 text-white">
              <p className="text-[28px] font-extrabold leading-[1.15]">Open in an afternoon.</p>
              <Link href="/rentals/join" className={`${cta} mt-5`}>
                Claim your city
              </Link>
            </li>
          </ol>
        </section>

        {/* ── The kit, printed for real ── */}
        <section className="bg-white" aria-labelledby="kit">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_1.3fr] lg:items-center">
            <div>
              <h2 id="kit" className={h2}>
                Your marketing, printed on day one.
              </h2>
              <p className={`${lede} text-[#3F5068]`}>A flyer with your booking QR code and a label for every tote. Print on Avery sheets and go.</p>
            </div>
            <div className="flex flex-col items-center justify-center gap-5 sm:flex-row sm:items-end sm:gap-6" aria-label="Sample flyer and tote labels for Storage Network Omaha">
              {/* Flyer: 8.5×11in shown at 30% */}
              <div className="shrink-0 overflow-hidden rounded-md shadow-[0_20px_40px_-12px_rgba(14,26,43,0.35)] ring-1 ring-[#DCE3EC]" style={{ width: "2.55in", height: "3.3in" }}>
                <div style={{ transform: "scale(0.3)", transformOrigin: "top left" }} aria-hidden>
                  <Flyer brand={SAMPLE_BRAND} />
                </div>
              </div>
              {/* Two labels: 4×2in at 55% */}
              <div className="flex flex-col gap-3">
                {[0, 1].map((i) => (
                  <div key={i} className={`${i ? "hidden sm:block" : ""} overflow-hidden rounded-md shadow-[0_12px_24px_-10px_rgba(14,26,43,0.35)] ring-1 ring-[#DCE3EC]`} style={{ width: "2.2in", height: "1.1in" }}>
                    <div style={{ transform: "scale(0.55)", transformOrigin: "top left", width: "4in", height: "2in" }} aria-hidden>
                      <RentLabel brand={SAMPLE_BRAND} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── A website is the easy part: what keeps it found ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="found">
          <h2 id="found" className={h2}>
            A website is the easy part.
          </h2>
          <p className={`${lede} text-[#3F5068]`}>Anyone can build a booking page. Keeping it found is the work.</p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {KEPT_FOUND.map(([title, body]) => (
              <li key={title} className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
                <p className="flex items-center gap-2.5 text-xl font-extrabold">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#FFC42E]">
                    <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
                  </span>
                  {title}
                </p>
                <p className="mt-2 text-lg leading-snug text-[#3F5068]">{body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-2xl font-extrabold">Skip the build, the upkeep and the guesswork.</p>
        </section>

        {/* ── Plans ── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="plans">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="plans" className="text-2xl font-extrabold">
              Starting at
            </h2>
            <p className="flex items-baseline gap-2">
              <span className="text-[88px] font-black leading-none tracking-tight tabular-nums sm:text-[112px]">{formatCents(fromCents)}</span>
              <span className="text-2xl font-bold text-[#56657B]">/mo</span>
            </p>
            <p className="mt-3 text-lg font-semibold text-[#3F5068]">No contract · No setup fee · Or pay per booking instead</p>

            <div className="mt-10 space-y-5 sm:hidden">
              {(
                [
                  [city, 1, "/rentals/join?plan=network", "Start a city site"],
                  [own, 2, "/rentals/join?plan=own_brand", "Use my own brand"],
                ] as const
              ).map(([p, col, href, label]) => (
                <div key={p.name} className={`rounded-2xl border-2 border-[#0E1A2B] p-5 ${col === 1 ? "bg-[#0E1A2B] text-white" : "bg-white"}`}>
                  <p className="text-xl font-extrabold">{p.name}</p>
                  <div className="mt-2">
                    <IntroPrice cents={p.priceCents} dark={col === 1} offer={offer} />
                  </div>
                  <ul className="mt-4 space-y-2 text-lg">
                    {COMPARE.filter((r) => r[col] !== false).map((r) => (
                      <li key={r[0]} className="flex gap-2">
                        <Check className={`mt-1 h-5 w-5 shrink-0 ${col === 1 ? "text-[#FFC42E]" : "text-[#0E1A2B]"}`} aria-hidden />
                        <span>{typeof r[col] === "string" ? `${r[0]}: ${r[col]}` : r[0]}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={href}
                    className={`mt-5 flex min-h-12 items-center justify-center rounded-xl text-lg font-extrabold ${col === 1 ? "bg-[#FFC42E] text-[#0E1A2B]" : "border-2 border-[#0E1A2B]"}`}
                  >
                    {label}
                  </Link>
                </div>
              ))}
            </div>

            <div className="mt-10 hidden overflow-x-auto rounded-2xl border-2 border-[#0E1A2B] bg-white sm:block">
              <table className="w-full min-w-[560px] border-collapse text-left text-lg">
                <thead>
                  <tr className="align-bottom">
                    <th scope="col" className="w-[34%] p-5">
                      <span className="sr-only">Feature</span>
                    </th>
                    {[city, own].map((p, i) => (
                      <th key={p.name} scope="col" className={`p-5 ${i === 0 ? "bg-[#0E1A2B] text-white" : ""}`}>
                        <span className="block text-xl font-extrabold">{p.name}</span>
                        <span className="mt-2 block">
                          <IntroPrice cents={p.priceCents} dark={i === 0} offer={offer} />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map(([row, a, b]) => (
                    <tr key={row} className="border-t border-[#DCE3EC]">
                      <th scope="row" className="p-5 font-semibold text-[#3F5068]">
                        {row}
                      </th>
                      <td className="bg-[#0E1A2B]/[0.04] p-5 font-semibold">
                        <Mark v={a} />
                      </td>
                      <td className="p-5 font-semibold">
                        <Mark v={b} />
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-[#DCE3EC]">
                    <td className="p-5" />
                    <td className="bg-[#0E1A2B]/[0.04] p-5">
                      <Link href="/rentals/join?plan=network" className="inline-flex min-h-12 items-center rounded-xl bg-[#FFC42E] px-5 text-lg font-extrabold hover:bg-[#FFD35C]">
                        Start a city site
                      </Link>
                    </td>
                    <td className="p-5">
                      <Link
                        href="/rentals/join?plan=own_brand"
                        className="inline-flex min-h-12 items-center rounded-xl border-2 border-[#0E1A2B] px-5 text-lg font-extrabold hover:bg-[#0E1A2B] hover:text-white"
                      >
                        Use my own brand
                      </Link>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* The other way to pay, on either plan */}
            <div className="mt-5 flex flex-col gap-4 rounded-2xl bg-[#F2F4F7] p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <p className="shrink-0">
                <span className="flex items-baseline gap-2">
                  {offer && (
                    <s className="text-3xl font-bold tabular-nums text-[#56657B]" aria-label={`was ${PER_BOOKING_FEE_PERCENT}%`}>
                      {PER_BOOKING_FEE_PERCENT}%
                    </s>
                  )}
                  <span className="text-[56px] font-extrabold leading-none tabular-nums">{feePercent(offer)}%</span>
                  <span className="text-lg font-semibold text-[#56657B]">per booking</span>
                </span>
                {offer && (
                  <span className="mt-1 block font-semibold text-[#56657B]">
                    First {INTRO_OFFER.months} months, then {PER_BOOKING_FEE_PERCENT}%
                  </span>
                )}
              </p>
              <p className="text-lg leading-relaxed text-[#3F5068]">
                <strong className="text-[#0E1A2B]">Rather not pay monthly?</strong> Pick per-booking pricing on either plan. No monthly fee: our cut comes out of the
                customer&apos;s card payment instead. You can switch between monthly and per booking once every 3 months.
              </p>
            </div>
            {/* The third plan: MAX with Marketing, the plan included */}
            <div className="mt-5 flex flex-col gap-4 rounded-2xl border-2 border-[#0E1A2B] bg-[#0E1A2B] p-5 text-white sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <p className="shrink-0">
                <span className="block text-xl font-extrabold">MAX with Marketing</span>
                <span className="mt-1 flex items-baseline gap-2">
                  <span className="text-[56px] font-extrabold leading-none tabular-nums">{formatCents(MAX_MARKETING_MONTHLY_CENTS).replace(/\.00$/, "")}</span>
                  <span className="text-lg font-semibold text-[#C3CEDD]">/mo</span>
                </span>
                <span className="mt-1 block font-semibold text-[#FFC42E]">First month half off</span>
              </p>
              <div className="text-lg leading-relaxed text-[#C3CEDD]">
                <p>
                  <strong className="text-white">Everything in either plan, plus we bring the customers.</strong> We find people near you who are about to move, talk
                  with them, and send you the ones ready to book. Your plan is included, so there&apos;s nothing else to pay.
                </p>
                <Link href="/rentals/scale" className="mt-2 inline-flex font-bold text-[#FFC42E] underline underline-offset-4">
                  How MAX with Marketing works
                </Link>
              </div>
            </div>
            <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-[#DCE3EC] bg-[#F4F6F9] p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-lg leading-relaxed text-[#3F5068]">
                <strong className="text-[#0E1A2B]">Several locations or affiliates?</strong> Run them as one network: each gets its own booking site under your brand, and
                your cut of every booking is paid to you.
              </p>
              <Link
                href="/rentals/network"
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#0E1A2B] px-5 py-3 font-bold text-white hover:bg-[#13233A]"
              >
                Start a network
              </Link>
            </div>
            <p className="mt-5 text-lg text-[#3F5068]">
              <strong className="text-[#0E1A2B]">{TOTE_RACK_ADDON}.</strong>{" "}
              <Link href="/invite" className="font-bold underline underline-offset-4">
                How it works
              </Link>
            </p>
          </div>
        </section>

        {/* ── The intro offer, for a limited number of businesses ── */}
        {offer && (
          <section className="bg-[#FFC42E]" aria-labelledby="offer">
            <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
              <h2 id="offer" className="text-[64px] font-black leading-none tracking-tight sm:text-[96px]">
                {INTRO_OFFER.percentOff}% off
              </h2>
              <p className="mt-3 text-2xl font-extrabold sm:text-3xl">your first {INTRO_OFFER.months} months</p>
              <p className="mt-2 text-xl font-semibold">
                For the next {spotsLeft} new {spotsLeft === 1 ? "business" : "businesses"} only.
              </p>
              <div>
                <Link
                  href="/rentals/join"
                  className="mt-8 inline-flex min-h-14 items-center justify-center rounded-xl bg-[#0E1A2B] px-7 text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/40"
                >
                  Claim your city
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* ── What you keep ── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="earn">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="earn" className={`${h2} max-w-2xl`}>
              Slide to see what you keep.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>Start with 30 totes and try the math.</p>
            <p className="mb-10 mt-3 inline-block rounded-lg bg-[#FFC42E] px-3 py-1 text-base font-extrabold text-[#0E1A2B]">Example only. Your results will vary.</p>
            <EarningsSlider introOpen={offer} />
          </div>
        </section>

        {/* ── It's a business expense ── */}
        <section className="bg-[#FFC42E]" aria-labelledby="writeoff">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-20 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div>
              <h2 id="writeoff" className={h2}>
                Write it off.
              </h2>
              <p className="mt-3 max-w-md text-xl leading-relaxed">
                The software that runs your business is a business expense. No yearly cap. Uncle Sam picks up about a third.
              </p>
            </div>
            <div className="rounded-2xl bg-[#0E1A2B] p-5 text-white sm:p-7">
              <ul className="divide-y divide-[#2A3D5E]">
                {(
                  [
                    [city.name, city.priceCents, "/month"],
                    [own.name, own.priceCents, "/month"],
                  ] as const
                ).map(([name, cents, per]) => (
                  <li key={name} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                    <span className="mr-auto text-lg font-bold">{name}</span>
                    <span className="text-lg tabular-nums text-[#C3CEDD]">{formatCents(cents)} →</span>
                    <span className="text-[28px] font-extrabold leading-none tabular-nums text-[#FFC42E]">
                      ≈{formatCents(afterTax(cents))}
                      <span className="text-base font-semibold text-[#C3CEDD]">{per} after taxes</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm leading-relaxed text-[#C3CEDD]">
                At a 22% federal bracket plus self-employment tax. A deduction lowers your taxes; it doesn&apos;t erase the cost. Your tax pro can confirm your rate.
              </p>
            </div>
          </div>
        </section>

        {/* ── Tote manager: included with every plan ── */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1.2fr_1fr] lg:items-center" aria-labelledby="totes">
          <div>
            <h2 id="totes" className={h2}>
              Give customers a move they can search.
            </h2>
            <p className={`${lede} text-[#3F5068]`}>
              With the tote manager, every tote gets a QR label. You track where each one is; your customers photo what&apos;s inside and search
              their whole move.
            </p>
            <p className="mt-4 text-lg font-bold">
              A <s className="font-semibold text-[#56657B]">{formatCents(TOTES_ADDON_PRICE_CENTS)}/month</s> value, free with every plan.
            </p>
          </div>
          <div className="mx-auto w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_24px_48px_-16px_rgba(14,26,43,0.35)] ring-1 ring-[#DCE3EC]" aria-hidden>
            <div className="flex items-center gap-4">
              <div className="h-24 w-24 shrink-0">
                <QRCode value={toteQrUrl(SAMPLE_CODE)} size={256} level="M" style={{ width: "100%", height: "auto" }} />
              </div>
              <div>
                <p className="text-2xl font-black tracking-wider">{formatToteCode(SAMPLE_CODE)}</p>
                <p className="text-[#56657B]">Kitchen: baking supplies</p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#F5F7FA] px-3 py-2.5 text-[#56657B]">
              <span aria-hidden>⌕</span> coffee maker
              <span className="ml-auto rounded-md bg-[#FFC42E] px-2 py-0.5 text-sm font-bold text-[#0E1A2B]">found</span>
            </div>
          </div>
        </section>

        {/* ── The Blueprint: for anyone, free with a business ── */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:pb-24" aria-labelledby="blueprint">
          <div className="grid gap-8 overflow-hidden rounded-2xl bg-[#0E1A2B] p-6 text-white sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <h2 id="blueprint" className={h2}>
                Not ready yet? Start with the Blueprint.
              </h2>
              <p className={`${lede} text-[#C3CEDD]`}>
                Our playbook for starting a tote rental business, as a game: {BLUEPRINT.length} levels, {BLUEPRINT_STEPS.length} steps and local links for your city. Climb from
                Empty Tote to {BLUEPRINT[BLUEPRINT.length - 1].rank}.
              </p>
              <p className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[44px] font-extrabold leading-none tabular-nums">{formatCents(BLUEPRINT_PRICE_CENTS)}</span>
                <span className="text-lg font-semibold text-[#C3CEDD]">{blueprintFree ? `on its own. ${BLUEPRINT_OFFER}` : "one time"}</span>
              </p>
              <Link href="/blueprint" className={`${cta} mt-6`}>
                Get the Blueprint
              </Link>
            </div>
            <div className="mx-auto w-full max-w-sm" aria-hidden>
              <Pyramid filled={34} lid="#FFC42E" />
            </div>
          </div>
        </section>

        {/* ── Questions ── */}
        <section className="mx-auto max-w-3xl px-4 pb-16 sm:pb-24" aria-labelledby="faq">
          <h2 id="faq" className="text-[28px] font-extrabold leading-tight">
            Quick answers
          </h2>
          <div className="mt-6 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
            {faq.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50">
                  {q}
                  <span className="text-2xl font-normal text-[#56657B] transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="pb-5 text-lg leading-relaxed text-[#3F5068]">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Start ── */}
        <section className="bg-[#0E1A2B] text-white">
          <div className="mx-auto max-w-6xl px-4 pb-28 pt-16 sm:py-24">
            <h2 className="text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-[66px]">
              Your city
              <span className="block text-[#FFC42E]">could be next.</span>
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>Join the network in your city, even if we&apos;re already there.</p>
            {offer && (
              <p className="mt-4 text-lg font-bold text-[#FFC42E]">
                {INTRO_OFFER.percentOff}% off for the next {spotsLeft} {spotsLeft === 1 ? "business" : "businesses"}
              </p>
            )}
            <div>
              <Link href="/rentals/join" className={`${cta} mt-8`}>
                Claim your city
              </Link>
            </div>
          </div>
        </section>
      </main>

      <StickyStart label={offer ? `Start for ${formatCents(introCents(own.priceCents))}/mo, ${INTRO_OFFER.percentOff}% off` : "Start my tote business"} />
    </div>
  );
}
