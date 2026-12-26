import SampleSites from "@/components/sites/SampleSites";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ChevronRight, Mail, Minus, Phone as PhoneIcon } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { ldJson, rentalsPlatformJsonLd } from "@/lib/schema/tote-rentals";
import { INTRO_OFFER, INTRO_SPOTS, MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS, PLAN_INCLUDES, STARTER_PACKAGES, TOTE_BUSINESS_PLANS, formatCents, introCents, storefrontUrl } from "@/lib/tote-business";
import { packIntro } from "@/lib/pack-intro";
import { PLATFORM } from "@/lib/platform-features";
import { handCounts } from "@/lib/rentals-fit";
import PackMaker from "./PackMaker";
import StickyStart from "./StickyStart";
import FunnelBeacon from "./FunnelBeacon";
import EarningsSlider from "./EarningsSlider";
import MaxLoop from "@/components/rentals/MaxLoop";
import MaxValue, { bookingsToCover } from "@/components/rentals/MaxValue";
import OneBooking from "@/components/rentals/OneBooking";
import OwnDomain from "@/components/rentals/OwnDomain";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import { BLUEPRINT, BLUEPRINT_OFFER, BLUEPRINT_PRICE_CENTS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals sells the way a lead pack does: give first, then show the platform.
//   1. Make your own free lead pack (PackMaker): emailed to them, and we have
//      their contact
//   2. What lands in their inbox: a sample of the leads and the site sketch
//   3. MAX with Marketing: we do the reaching out, and what it's worth
//   4. One booking by hand and with us
//   5. Their own domain, the dashboard, everything included
//   6. Plans (#plans), MAX with Marketing (#max-plan) first
//   7. Slide to see what you keep, quick answers, and back to the lead pack
// The lead pack pages themselves are /rentals/for/<token>.
// Buttons marked data-cta are counted (FunnelBeacon).
// ═══════════════════════════════════════════════════════════════════════════

const city = TOTE_BUSINESS_PLANS.network;
const own = TOTE_BUSINESS_PLANS.own_brand;
const fromCents = Math.min(city.priceCents, own.priceCents);

// Re-render every 5 minutes: the intro spots left and the Blueprint's free
// offer (which ends on a date) stay current.
export const revalidate = 300;

const SHARE_TITLE = "Start a tote rental business | Storage Network";
// Link previews (Instagram, Facebook, iMessage…) show this, not the site's
// tote-rack default. The card image is ./opengraph-image.png.
const SHARE_DESCRIPTION = `Free local leads for your tote rental business. We do the busywork, you deliver totes. Booking site, payments, scheduling and marketing handled. Free to set up, plans from ${formatCents(fromCents)}/mo when you go live, no contract.`;

export const metadata: Metadata = {
  title: SHARE_TITLE,
  description: `Get free local leads for your tote rental business, and a booking site to match, free to set up. Customers book, pay and sign your rental agreement online. Plans from ${formatCents(own.priceCents)}/month when you go live, no contract.`,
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

const SAMPLE_SITE = storefrontUrl("demo-totes");

/** Real screens from the dashboard (public/rentals-scale) */
const SCREENS: { src: string; title: string }[] = [
  { src: "home", title: "Your day, on one screen" },
  { src: "bookings", title: "Bookings come in ready" },
  { src: "max", title: "People ready to book, from MAX" },
  { src: "totes", title: "Every tote has a label" },
];

/** A made-up slice of a lead pack */
const SAMPLE_BUSINESS = { name: "Otter Haul", area: "Omaha, NE", site: null };
const SAMPLE_LEADS = [
  { name: "Copperleaf Realty", note: "Lists homes across west Omaha most weeks", phone: "(555) 555-0142", email: true },
  { name: "Tidy Wren Organizing", note: "Packs and stages homes before they sell", phone: "(555) 555-0167", email: false },
  { name: "Millrace Apartments", note: "Residents move in and out every month", phone: "(555) 555-0119", email: true },
];

type Cell = string | boolean;
const COMPARE: [string, Cell, Cell][] = [
  ["Your booking site", "yourcity.storage-network.app", "yourname.storage-network.app"],
  ["Name customers see", "Storage Network + your city", "Your business name"],
  ["Logo and colors", "Storage Network's", "Yours"],
  ["Your own domain name", false, true],
  ["Link to your own website", false, true],
  ["Bookings, payments, dashboard", true, true],
  ...PLAN_INCLUDES.map((x): [string, Cell, Cell] => [x, true, true]),
];

const FAQ: [string, string][] = [
  ["Is the lead pack really free?", "Yes. There's no card and nothing to sign up for. We make it so you can see how we find partners and customers, and you keep the list either way. It's one pack per business."],
  ["What do I need to start?", "Totes and a vehicle. Everything else is here."],
  ["Who gets the money?", "You. Payments go to your own Stripe account, and we take no cut. Stripe's card fee applies."],
  ["Is there a contract?", `No. ${formatCents(city.priceCents)} or ${formatCents(own.priceCents)} a month, flat. Cancel from your dashboard. No setup fee.`],
  [
    "Can my bookings pay for my plan?",
    "Yes, if you'd like. Pick 5 to 25% of each card booking to go toward your monthly charge, and the rest goes on your card. Once your bookings cover the charge, we stop taking a share until your next bill. Say your plan is $249 and you pick 10%: five $100 bookings put $50 toward it and $199 goes on your card. Busy month? Once $249 is covered, every other booking is all yours.",
  ],
  [
    "Is it tax deductible?",
    "Yes. Your plan is a business expense, with no yearly cap. A deduction lowers your taxes rather than refunding the cost: at a 22% bracket plus self-employment tax, about a third comes back. Ask your tax pro what applies to you.",
  ],
  [
    "I run several locations. Can they share one brand?",
    "Yes. Start a network: invite each location with its own link, and each gets its own booking site and dashboard under your name and logo. You set your cut of each booking (a percent or a flat fee) and choose, per location, whether you pay its plan or it pays its own.",
  ],
  [
    "Can I use my own domain name?",
    `Yes, on ${own.name} and MAX with Marketing, at no extra cost. Your booking site can take over your domain, or sit at book.yourname.com next to the website you have. You add one record where your domain is managed, and we show you how.`,
  ],
  ["Can I set it up before paying?", "Yes. Build your site and preview it, then start your plan when you're ready for bookings."],
];

/** "$119 → $59.50/month, first 3 months" (just "$119/month" once the offer's spots are gone) */
function IntroPrice({ cents, offer }: { cents: number; offer: boolean }) {
  const muted = "text-[#56657B]";
  if (!offer) {
    return (
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[44px] font-extrabold leading-none tabular-nums">{formatCents(cents)}</span>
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
        <span className="text-[44px] font-extrabold leading-none tabular-nums">{formatCents(introCents(cents))}</span>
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

/** A real dashboard screen in a phone frame */
function Phone({ src, alt, className = "", eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={`rounded-[30px] bg-[#1B2A40] p-2 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/10 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static screenshots */}
      <img src={`/rentals-scale/${src}.webp`} alt={alt} width={640} height={940} loading={eager ? "eager" : "lazy"} className="block h-auto w-full rounded-[23px]" />
    </div>
  );
}

const wrap = "mx-auto max-w-6xl px-4";
const h2 = "text-[34px] font-extrabold leading-[1.06] tracking-tight sm:text-[48px]";
const h3 = "text-[28px] font-extrabold leading-tight tracking-tight sm:text-[38px]";
const lede = "mt-4 max-w-2xl text-xl leading-relaxed";
const usd = (c: number) => formatCents(c).replace(/\.00$/, "");

export default async function RentalsSalesPage() {
  const blueprintFree = blueprintFreeForBusinesses();
  const offer = (await introSpotsLeftCached()) > 0;
  const hand = handCounts("1");
  // The middle starter package, one week
  const price = STARTER_PACKAGES[1].pricing_tiers[0].price_cents;
  const cover = bookingsToCover(price);
  const maxFirst = usd(Math.round(MAX_MARKETING_MONTHLY_CENTS * (1 - MAX_FIRST_MONTH_PERCENT_OFF / 100)));
  const sample = packIntro("Listing agents and real estate teams", SAMPLE_BUSINESS, SAMPLE_LEADS[0]);
  const faq: [string, string][] = [
    ...FAQ.slice(0, 4),
    [
      "What's the intro offer?",
      offer
        ? `New businesses pay half for their first ${INTRO_OFFER.months} months while the offer lasts: ${formatCents(introCents(city.priceCents))} or ${formatCents(introCents(own.priceCents))} a month. It's applied for you.`
        : `It was ${INTRO_OFFER.percentOff}% off the first ${INTRO_OFFER.months} months for our first ${INTRO_SPOTS} new businesses, and those spots are taken.`,
    ],
    ...FAQ.slice(4, -1),
    [
      "What's the Business Blueprint?",
      `Our step-by-step playbook for starting and growing a tote rental business: ${BLUEPRINT.length} levels, with local resources for your city. It's ${formatCents(BLUEPRINT_PRICE_CENTS)} on its own.${blueprintFree ? ` ${BLUEPRINT_OFFER}` : ""}`,
    ],
    ...FAQ.slice(-1),
  ];
  const schema = rentalsPlatformJsonLd({
    monthlyCents: [city.priceCents, own.priceCents],
    faqs: faq.map(([q, a]) => ({ q, a })),
  });

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}

      <FunnelBeacon />
      {/* ── 1. Their free lead pack ── */}
      <header className="overflow-hidden bg-[#0E1A2B] text-white">
        <div className={`${wrap} pb-14 pt-5 sm:pb-24`}>
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto sm:h-12" />
            </Link>
            <div className="flex items-center gap-5">
              <a href="#plans" className="inline-flex min-h-11 items-center text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Plans
              </a>
              <Link href="/login?redirect=/rentals/dashboard" className="inline-flex min-h-11 items-center text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Sign in
              </Link>
            </div>
          </nav>
          <div className="mt-7 grid gap-8 lg:mt-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-16">
            <div>
              <h1 className="text-balance text-[38px] font-extrabold leading-[1.04] tracking-tight sm:text-[60px]">Free local leads for your tote rental business.</h1>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#C3CEDD] sm:text-xl">
                Show us your business. We&apos;ll find realtors, organizers, movers and apartments near you who can send customers your way, and email you the list.
              </p>
              <p className="mt-6 hidden text-lg text-[#C3CEDD] lg:block">
                Just want a booking site?{" "}
                <Link href="/rentals/join" data-cta="hero" className="font-bold text-white underline underline-offset-4">
                  Build one free
                </Link>
              </p>
            </div>
            <PackMaker />
            <p className="text-lg text-[#C3CEDD] lg:hidden">
              Just want a booking site?{" "}
              <Link href="/rentals/join" data-cta="hero" className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-4">
                Build one free
              </Link>
            </p>
          </div>
        </div>
      </header>

      <main>
        {/* ── 2. What's in it ── */}
        <section className={`${wrap} py-16 sm:py-24`} aria-labelledby="inside">
          <h2 id="inside" className={h2}>
            What lands in your inbox
          </h2>
          <div className="mt-10 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
            <div className="rounded-3xl bg-white p-5 ring-1 ring-[#DCE3EC] sm:p-8">
              <h3 className="text-2xl font-extrabold leading-tight">Local partners, with how to reach them</h3>
              <p className="mt-2 text-lg leading-snug text-[#3F5068]">We check that every website is real and local. Here&apos;s a sample.</p>
              <ul className="mt-5 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
                {SAMPLE_LEADS.map((l) => (
                  <li key={l.name} className="py-4">
                    <p className="text-lg font-extrabold leading-snug">{l.name}</p>
                    <p className="text-base leading-snug text-[#3F5068]">{l.note}</p>
                    <p className="mt-2 flex flex-wrap gap-2 text-base font-semibold">
                      <span className="inline-flex items-center gap-2 rounded-lg bg-[#F2F4F7] px-3 py-1.5">
                        <PhoneIcon className="h-4 w-4" aria-hidden /> {l.phone}
                      </span>
                      {l.email && (
                        <span className="inline-flex items-center gap-2 rounded-lg bg-[#F2F4F7] px-3 py-1.5">
                          <Mail className="h-4 w-4" aria-hidden /> Email
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
              <h3 className="mt-7 text-2xl font-extrabold leading-tight">And what to say to them</h3>
              <p className="mt-3 whitespace-pre-line rounded-2xl rounded-bl-md bg-[#FFC42E] p-5 text-base leading-relaxed sm:text-lg">{sample.body}</p>
            </div>
            <div className="flex flex-col rounded-3xl bg-[#0E1A2B] p-5 text-white sm:p-8">
              <h3 className="text-2xl font-extrabold leading-tight">A sketch of your own booking site</h3>
              <p className="mb-8 mt-2 text-lg leading-snug text-[#C3CEDD]">Yours to look at in your pack. These three are samples.</p>
              <div className="my-auto">
                <SampleSites href={SAMPLE_SITE} />
              </div>
            </div>
          </div>
        </section>

        {/* ── 3. MAX with Marketing ── */}
        <section id="max" className="bg-[#0E1A2B] text-white" aria-labelledby="max-h">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="max-h" className={`${h2} max-w-3xl`}>
              Rather not make the calls? We&apos;ll make the connections.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>
              A lead pack is one search. With MAX with Marketing we look every day, talk with the people we find, and sell the tote rental for you. Your booking site takes it from there.
            </p>
            <div className="mt-10">
              <MaxLoop outsideHref={null} />
            </div>
            <div className="mt-16 grid gap-10 lg:grid-cols-[1.35fr_1fr] lg:items-center lg:gap-14">
              <div>
                <h3 className={`mb-6 ${h3}`}>The most for your money.</h3>
                <MaxValue />
              </div>
              <div className="rounded-3xl bg-[#FFC42E] p-6 text-[#0E1A2B] sm:p-8">
                <p className="text-[80px] font-extrabold leading-none tabular-nums">{cover}</p>
                <p className="mt-2 text-2xl font-extrabold leading-tight">bookings cover a month of MAX with Marketing.</p>
                <p className="mt-3 text-lg leading-snug">
                  At {usd(price)} a booking, before card fees and your own costs. Your first month is half off, at {maxFirst}.
                </p>
                <a href="#plans" data-cta="max-plans" className="mt-6 flex min-h-14 items-center justify-center rounded-xl bg-[#0E1A2B] px-5 text-xl font-extrabold text-white hover:bg-[#1B2D48]">
                  See the plans
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ── 4. One booking, two ways ── */}
        <section className={`${wrap} py-16 sm:py-24`} aria-labelledby="hand">
          <h2 id="hand" className={`${h2} max-w-3xl`}>
            {hand.today} jobs by hand. We cut it to {hand.network}.
          </h2>
          <p className={`${lede} text-[#3F5068]`}>One booking, start to finish, even when a tote comes back cracked. Each square is something you do yourself.</p>
          <div className="mt-10">
            <OneBooking stage="1" />
          </div>
          <p className="mt-4 text-lg text-[#3F5068]">
            &ldquo;Today&rdquo; is our picture of a rental run by hand.{" "}
            <Link href="/rentals/fit" className="font-bold text-[#0E1A2B] underline underline-offset-4">
              Count your own
            </Link>
          </p>
        </section>

        {/* ── 5. Their domain, the dashboard, everything ── */}
        <section id="domain" className="scroll-mt-4 border-y border-[#DCE3EC] bg-white" aria-labelledby="domain-h">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="domain-h" className={`${h2} max-w-3xl`}>
              Have your own domain name? Bring it.
            </h2>
            <p className={`${lede} text-[#3F5068]`}>Put your booking site on it, and customers see your name in the address bar. It comes with {own.name} and MAX with Marketing, at no extra cost.</p>
            <div className="mt-10">
              <OwnDomain domain={null} ours="yourname" />
            </div>
          </div>
        </section>

        <section className="bg-[#0E1A2B] text-white" aria-labelledby="screens">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="screens" className={h2}>
              Run it all from your phone.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>Real screens from the dashboard you get.</p>
            <ul className="-mx-4 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {SCREENS.map((s) => (
                <li key={s.src} className="w-[72%] shrink-0 snap-start sm:w-[44%] lg:w-auto">
                  <Phone src={s.src} alt="" />
                  <p className="mt-4 text-xl font-extrabold leading-tight">{s.title}</p>
                </li>
              ))}
            </ul>
            <h3 className={`mt-16 ${h3}`}>Everything it does for you</h3>
            <div className="mt-6 grid items-start gap-3 md:grid-cols-2">
              {PLATFORM.map((g) => (
                <details key={g.title} className="group rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 text-xl font-extrabold leading-snug focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] [&::-webkit-details-marker]:hidden">
                    {g.title}
                    <span className="text-2xl font-normal text-[#C3CEDD] transition group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <ul className="space-y-2.5 px-5 pb-5 text-lg leading-snug text-[#C3CEDD]">
                    {g.items.map((x) => (
                      <li key={x} className="flex gap-3">
                        <Check className="mt-1 h-5 w-5 shrink-0 text-[#FFC42E]" strokeWidth={3} aria-hidden />
                        {x}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── 6. Plans ── */}
        <section id="plans" className="scroll-mt-0 border-b border-[#DCE3EC] bg-white" aria-labelledby="plans-h">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="plans-h" className={h2}>
              Simple plans. No contract.
            </h2>
            <p className={`${lede} text-[#3F5068]`}>Every booking site is free to set up and preview. You pay when you go live.</p>

            <div id="max-plan" className="mt-10 grid scroll-mt-4 gap-8 rounded-3xl bg-[#FFC42E] p-6 sm:p-9 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-12">
              <div>
                <p className="text-lg font-extrabold">Best value</p>
                <h3 className="mt-1 text-[32px] font-extrabold leading-tight sm:text-[40px]">MAX with Marketing</h3>
                <p className="mt-4 flex flex-wrap items-baseline gap-x-3">
                  <s className="text-2xl font-bold" aria-label={`was ${usd(MAX_MARKETING_MONTHLY_CENTS)}`}>
                    {usd(MAX_MARKETING_MONTHLY_CENTS)}
                  </s>
                  <span className="text-[60px] font-extrabold leading-none tabular-nums">{maxFirst}</span>
                </p>
                <p className="mt-2 text-lg font-bold">First month, then {usd(MAX_MARKETING_MONTHLY_CENTS)}/month. Your booking site plan is included.</p>
                <p className="mt-4 text-lg leading-snug">The full plan. We build your booking site and bring you the customers.</p>
              </div>
              <div>
                <ul className="grid gap-x-6 gap-y-2.5 text-lg font-semibold leading-snug sm:grid-cols-2">
                  {["We find people near you who are about to move", "We talk with them and sell the rental", "Your booking site, on your own domain", "Payments, agreements and reminders", "Totes, bookings and schedule in one place", "Reviews asked for after every pickup"].map((x) => (
                    <li key={x} className="flex gap-2.5">
                      <Check className="mt-1 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
                <Link href="/rentals/join?plan=max" data-cta="plan-max" className="mt-7 flex min-h-16 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-4 text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/40">
                  Get MAX with Marketing <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
                </Link>
              </div>
            </div>

            <h3 className="mt-12 text-2xl font-extrabold">Or start with just the booking site</h3>
            <div className="mt-4 grid gap-5 md:grid-cols-2">
              <PlanCard name={own.name} cents={own.priceCents} offer={offer} tagline="Your name, logo and colors. You find the customers." href="/rentals/join?plan=own_brand" button="Use my own brand" points={["yourname.storage-network.app, or your own domain", "Your logo and colors", ...PLAN_INCLUDES.slice(0, 1)]} />
              <PlanCard name={city.name} cents={city.priceCents} offer={offer} tagline="Run under Storage Network and your city's name. You find the customers." href="/rentals/join?plan=network" button="Start a city site" points={["yourcity.storage-network.app", "Storage Network's logo and colors", ...PLAN_INCLUDES.slice(0, 1)]} />
            </div>

            <details className="group mt-5 rounded-2xl border border-[#DCE3EC]">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 text-lg font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50">
                Compare {city.name} and {own.name}
                <span className="text-2xl font-normal text-[#56657B] transition group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <div className="overflow-x-auto px-2 pb-2">
                <table className="w-full min-w-[520px] border-collapse text-left text-base sm:text-lg">
                  <thead>
                    <tr>
                      <th scope="col" className="w-[40%] p-4">
                        <span className="sr-only">Feature</span>
                      </th>
                      <th scope="col" className="p-4 font-extrabold">
                        {city.name}
                      </th>
                      <th scope="col" className="p-4 font-extrabold">
                        {own.name}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARE.map(([row, a, b]) => (
                      <tr key={row} className="border-t border-[#DCE3EC]">
                        <th scope="row" className="p-4 font-semibold text-[#3F5068]">
                          {row}
                        </th>
                        <td className="p-4 font-semibold">
                          <Mark v={a} />
                        </td>
                        <td className="p-4 font-semibold">
                          <Mark v={b} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            <ul className="mt-5 divide-y divide-[#DCE3EC] rounded-2xl border border-[#DCE3EC]">
              {(
                [
                  ["/max", "Keep the website you have", "We just send you the customers", "outside"],
                  ["/rentals/network", "Run several locations", "One network, under your brand", "network"],
                  ["/blueprint", "Haven't started yet", "Our step-by-step playbook", "blueprint"],
                ] as const
              ).map(([href, title, body, key]) => (
                <li key={href}>
                  <Link href={href} data-cta={`more-${key}`} className="flex min-h-16 items-center gap-3 px-5 py-3 hover:bg-[#F5F7FA] focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#FFC42E]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-extrabold leading-snug">{title}</span>
                      <span className="block text-base leading-snug text-[#3F5068]">{body}</span>
                    </span>
                    <ChevronRight className="h-6 w-6 shrink-0 text-[#56657B]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── 7. What you keep ── */}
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

        {/* ── Quick answers ── */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:py-24" aria-labelledby="faq">
          <h2 id="faq" className="text-[30px] font-extrabold leading-tight">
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

        {/* ── Back to the lead pack ── */}
        <section className="bg-[#FFC42E]">
          <div className={`${wrap} pb-28 pt-16 sm:py-24`}>
            <h2 className="max-w-3xl text-[42px] font-extrabold leading-[1.02] tracking-tight sm:text-[64px]">Start with the free leads.</h2>
            <p className="mt-4 max-w-xl text-xl leading-relaxed">See who&apos;s near you before you decide on anything.</p>
            <a href="#pack" data-cta="close" className="mt-8 inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-7 text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/40">
              Get my free lead pack
            </a>
          </div>
        </section>
      </main>

      <StickyStart />
    </div>
  );
}

function PlanCard({ name, cents, offer, tagline, href, button, points }: { name: string; cents: number; offer: boolean; tagline: string; href: string; button: string; points: string[] }) {
  return (
    <div className="flex flex-col rounded-3xl bg-white p-6 ring-1 ring-[#DCE3EC] sm:p-7">
      <h4 className="text-2xl font-extrabold">{name}</h4>
      <div className="mt-3">
        <IntroPrice cents={cents} offer={offer} />
      </div>
      <p className="mt-4 text-lg leading-snug text-[#3F5068]">{tagline}</p>
      <ul className="mb-6 mt-4 space-y-2 text-lg leading-snug">
        {points.map((x) => (
          <li key={x} className="flex gap-2">
            <Check className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{x}</span>
          </li>
        ))}
      </ul>
      <Link href={href} data-cta={href.endsWith("own_brand") ? "plan-own_brand" : "plan-network"} className="mt-auto flex min-h-14 items-center justify-center rounded-xl text-lg font-extrabold ring-2 ring-[#0E1A2B] hover:bg-[#F2F4F7]">
        {button}
      </Link>
    </div>
  );
}
