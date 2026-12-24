import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays, Check, ChevronRight, CreditCard, FileSignature, Globe, Mail, Megaphone, Minus, QrCode, ThumbsUp, Users } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { ldJson, rentalsPlatformJsonLd } from "@/lib/schema/tote-rentals";
import { INTRO_OFFER, INTRO_SPOTS, MAX_MARKETING_MONTHLY_CENTS, PLAN_INCLUDES, TOTES_ADDON_PRICE_CENTS, SIGNUP_STAGES, TOTE_BUSINESS_PLANS, formatCents, introCents, storefrontUrl } from "@/lib/tote-business";
import AddressBuilder from "./AddressBuilder";
import StickyStart from "./StickyStart";
import FunnelBeacon from "./FunnelBeacon";
import EarningsSlider from "./EarningsSlider";
import NetworkMap from "./NetworkMap";
import MaxLoop from "@/components/rentals/MaxLoop";
import { getNetworkMarkets } from "@/lib/server/network-markets";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import { BLUEPRINT, BLUEPRINT_OFFER, BLUEPRINT_PRICE_CENTS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals — show the platform, then price it. One idea per screen:
//   1. Your booking site, free to set up (with a sample site)
//      then "Where are you today?" sends each kind of owner the right way
//   2. Eight tools in one login (the infographic)
//   3. See it working (real screens)
//   4. Open in an afternoon (3 steps)
//   5. Plans (#plans), MAX with Marketing (#max), the intro offer
//   6. Slide to see what you keep
//   7. Where we are, quick answers, start
// Lead pack pages (/rentals/for/<token>) have their own plan cards, which go
// straight to signup (/rentals/join?pack=<token>&plan=…).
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
const SHARE_DESCRIPTION = `We do the busywork, you deliver totes. Booking site, payments, scheduling and marketing handled. Free to set up, plans from ${formatCents(fromCents)}/mo when you go live, no contract.`;

export const metadata: Metadata = {
  title: SHARE_TITLE,
  description: `Your tote rental booking site, built for you, free. Customers book, pay and sign your rental agreement online. Plans from ${formatCents(own.priceCents)}/month when you go live, no contract.`,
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

/** The infographic: what a tote rental business runs on, each in one line. */
const TOOLS: { icon: typeof Globe; name: string; does: string; instead: string }[] = [
  { icon: Globe, name: "Booking site", does: "Your packages, prices and open dates, live today.", instead: "a website builder" },
  { icon: CreditCard, name: "Card payments", does: "Paid at booking, straight to your own Stripe account.", instead: "invoices and chasing payments" },
  { icon: CalendarDays, name: "Scheduling", does: "Every drop-off and pickup on one calendar. Block days off.", instead: "a booking calendar app" },
  { icon: FileSignature, name: "Rental agreements", does: "Signed at checkout, with a copy emailed to both of you.", instead: "an e-signature service" },
  { icon: Mail, name: "Customer emails", does: "Confirmations, reminders and pickup notices, sent for you.", instead: "email software" },
  { icon: Users, name: "Sales and contacts", does: "Customers, realtors and partners, with follow-ups due today.", instead: "a CRM" },
  { icon: ThumbsUp, name: "Reviews", does: "Asked after every pickup and shown on your site.", instead: "a review tool" },
  { icon: Megaphone, name: "Marketing", does: "Your city page, flyers, tote labels and QR codes.", instead: "a designer and a print run" },
];

const SAMPLE_SITE = storefrontUrl("demo-totes");

/** Where each answer to "Where are you today?" goes */
const STAGE_HREF: Record<(typeof SIGNUP_STAGES)[number]["stage"], string> = {
  starting: "/rentals/join?stage=starting",
  messages: "/rentals/join?stage=messages&plan=own_brand",
  website: "/rentals/fit?stage=2",
};

/** Real screens from a live business's dashboard (public/rentals-scale) */
const SCREENS: { src: string; title: string; body: string }[] = [
  { src: "bookings", title: "Bookings come in ready", body: "Dates, totes, address and payment. Confirm, then mark delivered and picked up." },
  { src: "schedule", title: "Your week at a glance", body: "Drop-offs and pickups by day, with time windows. Block a day in one tap." },
  { src: "sales", title: "Follow-ups that don't slip", body: "Realtors, partners and past customers, with who to call today." },
  { src: "totes", title: "Every tote, tracked", body: "Each tote gets a QR label. Scan it at drop-off and pickup." },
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

const FAQ: [string, string][] = [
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
  ["Can I set it up before paying?", "Yes. Build your site and preview it, then start your plan when you're ready for bookings."],
];

/** "$119 → $59.50/month, first 3 months" (just "$119/month" once the offer's spots are gone) */
function IntroPrice({ cents, dark, offer }: { cents: number; dark?: boolean; offer: boolean }) {
  const muted = dark ? "text-[#C3CEDD]" : "text-[#56657B]";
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

const cta =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const h2 = "text-[34px] font-extrabold leading-[1.06] tracking-tight sm:text-[48px]";
const lede = "mt-4 max-w-2xl text-xl leading-relaxed";

export default async function RentalsSalesPage() {
  const blueprintFree = blueprintFreeForBusinesses();
  const [markets, spotsLeft] = await Promise.all([getNetworkMarkets().catch(() => []), introSpotsLeftCached()]);
  const offer = spotsLeft > 0;
  const faq: [string, string][] = [
    ...FAQ.slice(0, 3),
    [
      "What's the intro offer?",
      offer
        ? `New businesses pay half for their first ${INTRO_OFFER.months} months while the offer lasts: ${formatCents(introCents(city.priceCents))} or ${formatCents(introCents(own.priceCents))} a month. It's applied for you.`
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
    faqs: faq.map(([q, a]) => ({ q, a })),
  });
  const priceLine = `Free to set up and preview. Plans from ${formatCents(fromCents)}/month when you go live, no contract.`;
  const offerLine = `${INTRO_OFFER.percentOff}% off your first ${INTRO_OFFER.months} months while the intro offer lasts.`;

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}

      <FunnelBeacon />
      {/* ── 1. The promise, with a sample site ── */}
      <header className="overflow-hidden bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <div className="flex items-center gap-5">
              <a href="#plans" className="hidden text-lg font-semibold text-[#C3CEDD] hover:text-white sm:inline">
                Pricing
              </a>
              <Link href="/login?redirect=/rentals/dashboard" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Sign in
              </Link>
              <Link href="/rentals/join" data-cta="nav" className="hidden rounded-xl bg-[#FFC42E] px-4 py-2.5 font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] sm:inline-flex">
                Build my site free
              </Link>
            </div>
          </nav>

          <div className="mt-9 grid gap-12 lg:mt-16 lg:gap-14 lg:grid-cols-[1.15fr_1fr] lg:items-center">
            <div>
              <h1 className="text-[42px] font-extrabold leading-[1.02] tracking-tight sm:text-[64px]">
                Your tote rental booking site, <span className="text-[#FFC42E]">built for you, free.</span>
              </h1>
              <p className={`${lede} text-[#C3CEDD]`}>
                Customers book, pay and sign your rental agreement online. You deliver and pick up the totes. Paid straight to your Stripe account, no cut taken.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-start xl:flex-row">
                <Link href="/rentals/join" data-cta="hero" className={`${cta} whitespace-nowrap xl:px-5 xl:text-lg`}>
                  Build my booking site free <ArrowRight className="h-5 w-5" aria-hidden />
                </Link>
                <a href={SAMPLE_SITE} target="_blank" rel="noopener" data-cta="sample" className="inline-flex min-h-14 items-center justify-center whitespace-nowrap rounded-xl px-7 text-xl font-bold xl:px-5 xl:text-lg text-white ring-2 ring-white/25 hover:bg-white/10">
                  See a sample booking page
                </a>
              </div>
              <p className="mt-5 text-lg font-semibold text-white">{priceLine}</p>
              {offer && <p className="mt-1 text-lg text-[#C3CEDD]">{offerLine}</p>}
            </div>

            <SampleSite />
          </div>
        </div>
      </header>

      <main>
        {/* ── Where are you today? Each answer goes the right way ── */}
        <section className="border-b border-[#DCE3EC] bg-white" aria-labelledby="stage">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <h2 id="stage" className="text-[30px] font-extrabold leading-tight tracking-tight sm:text-[38px]">
              Where are you today?
            </h2>
            <ul className="mt-6 grid gap-3 md:grid-cols-3">
              {SIGNUP_STAGES.map((c) => (
                <li key={c.stage}>
                  <Link
                    href={STAGE_HREF[c.stage]}
                    data-cta={`stage-${c.stage}`}
                    className="flex h-full min-h-[84px] items-center gap-3 rounded-2xl p-5 ring-2 ring-[#DCE3EC] hover:ring-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xl font-extrabold leading-snug">{c.title}</span>
                      <span className="mt-1 block text-base leading-snug text-[#3F5068]">{c.detail}</span>
                    </span>
                    <ChevronRight className="h-6 w-6 shrink-0 text-[#56657B]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── 2. Eight tools, one login ── */}
        <section id="tools" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16 sm:py-24" aria-labelledby="tools-h">
          <div className="max-w-3xl">
            <h2 id="tools-h" className={h2}>
              Eight tools. One login.
            </h2>
            <p className={`${lede} text-[#3F5068]`}>Everything a tote rental business runs on, already connected. A booking fills your calendar, signs the agreement, sends the emails and asks for the review.</p>
          </div>

          <div className="relative mt-12">
            {/* The hub, between the two columns on wide screens */}
            <div className="mx-auto mb-6 flex max-w-sm flex-col items-center rounded-3xl bg-[#0E1A2B] px-6 py-7 text-center text-white lg:absolute lg:left-1/2 lg:top-1/2 lg:mb-0 lg:w-[250px] lg:-translate-x-1/2 lg:-translate-y-1/2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/Header_avatar_logo.png" alt="" className="h-16 w-16 rounded-full" />
              <p className="mt-3 text-2xl font-extrabold leading-tight">Your tote rental business</p>
              <p className="mt-1 text-base text-[#C3CEDD]">One dashboard, on your phone</p>
              <p className="mt-4 rounded-lg bg-[#FFC42E] px-3 py-1 text-base font-extrabold text-[#0E1A2B]">8 in 1</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_250px_1fr] lg:gap-x-10 lg:gap-y-4">
              {TOOLS.map((t, i) => {
                const Icon = t.icon;
                // Wide screens: four on the left, four on the right of the hub
                const col = i < 4 ? "lg:col-start-1" : "lg:col-start-3";
                const row = ["lg:row-start-1", "lg:row-start-2", "lg:row-start-3", "lg:row-start-4"][i % 4];
                return (
                  <li key={t.name} className={`${col} ${row} relative flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]`}>
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFC42E]">
                      <Icon className="h-6 w-6 text-[#0E1A2B]" strokeWidth={2.25} aria-hidden />
                    </span>
                    <div>
                      <p className="text-xl font-extrabold leading-tight">{t.name}</p>
                      <p className="mt-1 text-base leading-snug text-[#3F5068]">{t.does}</p>
                      <p className="mt-2 text-sm font-semibold text-[#8593A6]">Instead of {t.instead}</p>
                    </div>
                    {/* A connector toward the hub */}
                    <span className={`absolute top-1/2 hidden h-0.5 w-10 border-t-2 border-dashed border-[#C9D3E0] lg:block ${i < 4 ? "-right-10" : "-left-10"}`} aria-hidden />
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mt-8 flex flex-col gap-3 rounded-2xl bg-[#0E1A2B] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <p className="flex items-center gap-3 text-lg">
              <QrCode className="h-7 w-7 shrink-0 text-[#FFC42E]" aria-hidden />
              <span>
                <strong>Plus the tote manager:</strong> a QR label on every tote, so customers can search their whole move. A{" "}
                <s className="text-[#C3CEDD]">{formatCents(TOTES_ADDON_PRICE_CENTS)}/month</s> value, free with every plan.
              </span>
            </p>
          </div>
        </section>

        {/* ── 3. See it working ── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="screens">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="screens" className={h2}>
              Run it all from your phone.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>Real screens from the dashboard you get.</p>
            <ul className="-mx-4 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {SCREENS.map((s) => (
                <li key={s.src} className="w-[72%] shrink-0 snap-start sm:w-[44%] lg:w-auto">
                  <Phone src={s.src} alt={s.title} />
                  <p className="mt-5 text-xl font-extrabold leading-tight">{s.title}</p>
                  <p className="mt-1.5 text-base leading-snug text-[#C3CEDD]">{s.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── MAX with Marketing: we bring the customers ── */}
        <section className="border-t border-[#2A3D5E] bg-[#0E1A2B] text-white" aria-labelledby="max-h">
          <div className="mx-auto max-w-6xl px-4 pb-16 sm:pb-24">
            <div className="pt-16 sm:pt-24">
              <p className="text-lg font-bold text-[#FFC42E]">MAX with Marketing</p>
              <h2 id="max-h" className={`${h2} mt-1 max-w-3xl scroll-mt-6`}>
                We go get the customers, too.
              </h2>
              <p className={`${lede} text-[#C3CEDD]`}>
                We warm up the comment sections where your customers are: realtors&apos; listing posts, moving and storage companies, renovation posts and campus parent
                groups near you. Then we talk with them in DMs and sell the tote rental for you.
              </p>
            </div>
            <div className="mt-10">
              <MaxLoop />
            </div>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href="#max" className={cta}>
                See MAX pricing
              </a>
            </div>
          </div>
        </section>

        {/* ── 4. Open in an afternoon ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="how">
          <h2 id="how" className={h2}>
            Open in an afternoon.
          </h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {(
              [
                ["Set up your site", "Pick your packages and prices (we start you with ours), your delivery area and your rental terms. Your brand, or ours."],
                ["Get found", "You're featured on your city's page from day one. Print your flyer and tote labels, and share your link."],
                ["Deliver and get paid", "Customers book and pay online. You get the details, drop off the totes and pick them up."],
              ] as const
            ).map(([title, body], i) => (
              <li key={title} className="rounded-2xl bg-white p-6 ring-1 ring-[#DCE3EC]">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0E1A2B] text-lg font-extrabold text-[#FFC42E] tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <p className="mt-4 text-2xl font-extrabold leading-tight">{title}</p>
                <p className="mt-2 text-lg leading-snug text-[#3F5068]">{body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-lg text-[#3F5068]">
            <strong className="text-[#0E1A2B]">Want a hand?</strong> Once you sign up, you can book a 15-minute launch call and we&apos;ll set up your site with you.
          </p>
          <AddressBuilderOnLight />
        </section>

        {/* ── 5. Plans ── */}
        <section id="plans" className="scroll-mt-4 border-y border-[#DCE3EC] bg-white" aria-labelledby="plans-h">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="plans-h" className={h2}>
              Simple plans. No contract.
            </h2>
            <p className={`${lede} text-[#3F5068]`}>Every plan has every tool above. Pick how customers see you, or let us bring the customers too.</p>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              <PlanCard name={city.name} cents={city.priceCents} offer={offer} dark tagline="Run under Storage Network + your city. We handle the brand." href="/rentals/join?plan=network" button="Start a city site" points={["yourcity.storage-network.app", "Storage Network's logo and colors", ...PLAN_INCLUDES.slice(0, 2)]} />
              <PlanCard name={own.name} cents={own.priceCents} offer={offer} tagline="Your name, logo and colors, linked from your own website." href="/rentals/join?plan=own_brand" button="Use my own brand" points={["yourname.storage-network.app", "Your logo and colors", "Link to your own website", ...PLAN_INCLUDES.slice(0, 1)]} />
              <div id="max" className="flex scroll-mt-4 flex-col rounded-3xl bg-[#FFC42E] p-6 sm:p-7">
                <p className="text-sm font-extrabold">Most hands-off</p>
                <p className="mt-1 text-2xl font-extrabold">MAX with Marketing</p>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="text-[44px] font-extrabold leading-none tabular-nums">{formatCents(MAX_MARKETING_MONTHLY_CENTS).replace(/\.00$/, "")}</span>
                  <span className="text-lg font-semibold">/month</span>
                </p>
                <p className="mt-1 text-base font-bold">First month half off. Your plan is included.</p>
                <p className="mt-4 text-lg leading-snug">We find people near you who are about to move, talk with them in DMs and sell the tote rental for you, several times a day.</p>
                <ul className="mt-4 space-y-2 text-lg">
                  {["Everything in either plan", "Comments and DMs as Storage Network", "Customers who book on your site"].map((x) => (
                    <li key={x} className="flex gap-2">
                      <Check className="mt-1 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-6">
                  <p className="mb-3 text-base font-semibold">Build your site free, then turn MAX on.</p>
                  <Link href="/rentals/join?plan=max" data-cta="plan-max" className="flex min-h-12 items-center justify-center rounded-xl bg-[#0E1A2B] text-lg font-extrabold text-white hover:bg-[#1B2D48]">
                    Start with MAX
                  </Link>
                </div>
              </div>
            </div>

            {/* Booking pay-down, on any plan */}
            <div className="mt-5 flex flex-col gap-4 rounded-2xl bg-[#F2F4F7] p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <p className="shrink-0">
                <span className="flex items-baseline gap-2">
                  <span className="text-[48px] font-extrabold leading-none tabular-nums">5–25%</span>
                  <span className="text-lg font-semibold text-[#56657B]">of bookings</span>
                </span>
                <span className="mt-1 block font-semibold text-[#56657B]">Only up to your plan price</span>
              </p>
              <p className="text-lg leading-relaxed text-[#3F5068]">
                <strong className="text-[#0E1A2B]">Let bookings pay your plan.</strong> Pick a share of each card booking to go toward your monthly charge. Once it&apos;s covered, every
                other booking is all yours. Turn it on or off any time.
              </p>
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

            <p className="mt-5 rounded-2xl border border-[#DCE3EC] p-5 text-lg text-[#3F5068]">
              <strong className="text-[#0E1A2B]">Several locations?</strong> Run them as one network under your brand, with your cut of every booking paid to you.{" "}
              <Link href="/rentals/network" className="font-bold text-[#0E1A2B] underline underline-offset-4">
                Start a network
              </Link>
            </p>
          </div>
        </section>

        {/* ── The intro offer, for a limited number of businesses ── */}
        {offer && (
          <section className="bg-[#FFC42E]" aria-labelledby="offer">
            <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-16">
              <div>
                <h2 id="offer" className="text-[56px] font-black leading-none tracking-tight sm:text-[80px]">
                  {INTRO_OFFER.percentOff}% off
                </h2>
                <p className="mt-2 text-2xl font-extrabold">
                  your first {INTRO_OFFER.months} months, while the intro offer lasts
                </p>
              </div>
              <Link
                href="/rentals/join"
                data-cta="offer"
                className="inline-flex min-h-14 shrink-0 items-center justify-center rounded-xl bg-[#0E1A2B] px-7 text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/40"
              >
                Build my booking site free
              </Link>
            </div>
          </section>
        )}

        {/* ── 6. What you keep ── */}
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

        {/* ── 7. Where we are ── */}
        {markets.length > 1 && (
          <section className="mx-auto max-w-6xl px-4 pt-16 sm:pt-24" aria-labelledby="network">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.5fr] lg:items-center">
              <div>
                <h2 id="network" className={h2}>
                  {markets.length} installer markets and counting.
                </h2>
                <p className={`${lede} text-[#3F5068]`}>This is our tote rack installer network. It started in Omaha and now runs across the West, the Midwest and the East. You can start your tote rental business in any of these cities, or in yours.</p>
              </div>
              <div className="rounded-3xl bg-[#0E1A2B] p-4 sm:p-6">
                <NetworkMap markets={markets} />
              </div>
            </div>
          </section>
        )}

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
          <p className="mt-6 text-lg text-[#3F5068]">
            Not ready yet?{" "}
            <Link href="/blueprint" className="font-bold text-[#0E1A2B] underline underline-offset-4">
              Start with the Blueprint
            </Link>
            , our step-by-step playbook. Already running rentals?{" "}
            <Link href="/rentals/fit" className="font-bold text-[#0E1A2B] underline underline-offset-4">
              Take the 20-second check
            </Link>
            . Happy with your own site?{" "}
            <Link href="/max" className="font-bold text-[#0E1A2B] underline underline-offset-4">
              Get just the customers
            </Link>
            .
          </p>
        </section>

        {/* ── Start ── */}
        <section className="bg-[#0E1A2B] text-white">
          <div className="mx-auto max-w-6xl px-4 pb-28 pt-16 sm:py-24">
            <h2 className="text-[46px] font-extrabold leading-[1.0] tracking-tight sm:text-[70px]">
              Your city
              <span className="block text-[#FFC42E]">could be next.</span>
            </h2>
            <div className="mt-8">
              <Link href="/rentals/join" data-cta="close" className={cta}>
                Build my booking site free <ArrowRight className="h-5 w-5" aria-hidden />
              </Link>
            </div>
            <p className="mt-4 text-lg font-semibold text-[#C3CEDD]">
              {priceLine}
              {offer && ` ${offerLine}`}
            </p>
          </div>
        </section>
      </main>

      <StickyStart />
    </div>
  );
}

function PlanCard({ name, cents, offer, dark, tagline, href, button, points }: { name: string; cents: number; offer: boolean; dark?: boolean; tagline: string; href: string; button: string; points: string[] }) {
  return (
    <div className={`flex flex-col rounded-3xl p-6 sm:p-7 ${dark ? "bg-[#0E1A2B] text-white" : "bg-white ring-2 ring-[#0E1A2B]"}`}>
      <p className={`text-sm font-extrabold ${dark ? "text-[#FFC42E]" : "text-[#56657B]"}`}>{dark ? "Easiest start" : "Your brand"}</p>
      <p className="mt-1 text-2xl font-extrabold">{name}</p>
      <div className="mt-3">
        <IntroPrice cents={cents} dark={dark} offer={offer} />
      </div>
      <p className={`mt-4 text-lg leading-snug ${dark ? "text-[#C3CEDD]" : "text-[#3F5068]"}`}>{tagline}</p>
      <ul className="mt-4 space-y-2 text-lg">
        {points.map((x) => (
          <li key={x} className="flex gap-2">
            <Check className={`mt-1 h-5 w-5 shrink-0 ${dark ? "text-[#FFC42E]" : ""}`} strokeWidth={3} aria-hidden />
            {x}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        <Link href={href} data-cta={href.endsWith("own_brand") ? "plan-own_brand" : "plan-network"} className={`flex min-h-12 items-center justify-center rounded-xl text-lg font-extrabold ${dark ? "bg-[#FFC42E] text-[#0E1A2B] hover:bg-[#FFD35C]" : "bg-[#0E1A2B] text-white hover:bg-[#1B2D48]"}`}>
          {button}
        </Link>
      </div>
    </div>
  );
}

/** The customer's view: our sample business's booking page (demo-totes) */
function SampleSite() {
  const green = "#1F6B45";
  return (
    <a
      href={SAMPLE_SITE}
      target="_blank"
      rel="noopener"
      data-cta="sample-card"
      aria-label="Open the sample booking page for Demo Totes Omaha"
      className="mx-auto block w-full max-w-[420px] overflow-hidden rounded-3xl bg-white text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/10 transition hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className="block bg-[#E9EDF2] py-2 text-center text-sm font-semibold text-[#56657B]">{SAMPLE_SITE.replace("https://", "")} · sample</span>
      <span className="block px-6 pb-6 pt-5 text-white" style={{ background: green }}>
        <span className="block text-lg font-bold">Demo Totes Omaha</span>
        <span className="mt-1 block text-[28px] font-extrabold leading-[1.1]">Moving totes, delivered across Omaha.</span>
      </span>
      <span className="block space-y-2.5 p-5">
        {[
          ["Studio", "15 totes, 1 week", "$79"],
          ["Home", "30 totes, 1 week", "$129"],
        ].map(([name, what, price]) => (
          <span key={name} className="flex items-center justify-between rounded-xl px-4 py-3 ring-1 ring-[#DCE3EC]">
            <span>
              <span className="block text-lg font-extrabold leading-tight">{name}</span>
              <span className="block text-base text-[#56657B]">{what}</span>
            </span>
            <span className="text-xl font-extrabold tabular-nums">{price}</span>
          </span>
        ))}
        <span className="flex min-h-12 items-center justify-center rounded-xl text-lg font-extrabold text-white" style={{ background: green }}>
          Book now
        </span>
      </span>
    </a>
  );
}

/** The type-your-city address preview, in a dark card on the light section */
function AddressBuilderOnLight() {
  return (
    <div className="mt-6 rounded-3xl bg-[#0E1A2B] px-5 pb-6 pt-1 text-white sm:px-8 sm:pb-8">
      <AddressBuilder />
    </div>
  );
}
