import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays, Check, ChartNoAxesCombined, QrCode, Smartphone, Tags, Zap } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_ANNUAL_CENTS, MAX_MARKETING_MONTHLY_CENTS, formatCents } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals/scale — the "under 75 bookings a month? keep scrolling" reel, as
// a page. Straight talk for tote rental operators already moving volume:
// what the platform runs, why MAX Marketing is wasted on a small operation,
// and the offer: MAX with Marketing, which includes the Storage Network
// plan, first month half off (MAX_FIRST_MONTH_PERCENT_OFF on a business's
// first monthly MAX checkout).
// ═══════════════════════════════════════════════════════════════════════════

const MONTH = formatCents(MAX_MARKETING_MONTHLY_CENTS).replace(/\.00$/, "");
const YEAR = formatCents(MAX_MARKETING_ANNUAL_CENTS).replace(/\.00$/, "");
const FIRST = formatCents((MAX_MARKETING_MONTHLY_CENTS * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100).replace(/\.00$/, "");

const TITLE = "Built for high-volume tote rental businesses | Storage Network";
const DESCRIPTION = `Under 75 bookings a month? Keep scrolling. Storage Network is built for moving-tote rental operators already moving volume: live bookings, tote QR tracking, scheduling, pricing tiers, a sales pipeline and customers found for you. MAX with Marketing is ${MONTH}/month with your plan included, first month half off.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/rentals/scale" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/rentals/scale", type: "website", siteName: "Storage Network", locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const RUNS: { icon: React.ReactNode; title: string; body: string; shot: string; alt: string }[] = [
  {
    icon: <Zap className="h-5 w-5" />,
    title: "Live bookings",
    body: "Requests, confirmations and payments land on your phone. Confirm, deliver, mark picked up.",
    shot: "bookings",
    alt: "Bookings: the week's drop-offs and pickups, new requests and today's stops",
  },
  {
    icon: <QrCode className="h-5 w-5" />,
    title: "Tote QR tracking",
    body: "Every tote gets its own ID and QR code. Scan it onto an order. Know what's on the shelf and what's out.",
    shot: "totes",
    alt: "A tote's QR code label, ready to print",
  },
  {
    icon: <CalendarDays className="h-5 w-5" />,
    title: "Drop-off and pickup scheduling",
    body: "One calendar for every drop-off and pickup. Block the days you're full.",
    shot: "schedule",
    alt: "The schedule: a month of drop-offs and pickups",
  },
  {
    icon: <Tags className="h-5 w-5" />,
    title: "Pricing tiers",
    body: "Packages by home size and rental length. Change a price and your site updates.",
    shot: "pricing",
    alt: "Pricing: four packages by tote count, each with a price for 1 and 2 weeks",
  },
  {
    icon: <ChartNoAxesCombined className="h-5 w-5" />,
    title: "Sales pipeline",
    body: "Realtors, property managers and movers, with who to follow up with today.",
    shot: "sales",
    alt: "Sales: contacts, partners and customers, with follow-ups due",
  },
  {
    icon: <Smartphone className="h-5 w-5" />,
    title: "All from your phone",
    body: "Your booking site on your own domain, your branding kit and your dashboard. Run it from the truck.",
    shot: "home",
    alt: "The dashboard home: bookings, totes, pricing, sales and settings",
  },
];

const MAX = [
  "We find people in your area talking about moving and send them to your booking site",
  "We work the realtors, movers and property managers around every move",
  "We show up where people shop for boxes and make the case for renting totes",
  "Follow-up emails go out on their own, timed to each customer's move",
  "Local pages that rank in your city and sell against cardboard",
];

const yellow = "text-[#FFC42E]";
const cta =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-7 text-lg font-black uppercase tracking-wide text-[#0B1424] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const ghost =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl px-6 text-lg font-bold text-white ring-1 ring-white/25 hover:bg-white/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30";
const h2 = "text-[30px] font-black uppercase leading-[1.05] tracking-tight sm:text-[44px]";

/** One of the app's screens, framed like the reel's phone card */
function Screen({ name, alt, className = "" }: { name: string; alt: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small static screenshots
    <img
      src={`/rentals-scale/${name}.webp`}
      alt={alt}
      width={640}
      height={940}
      loading="lazy"
      className={`h-auto w-full rounded-[22px] ring-2 ring-[#FFC42E]/70 shadow-2xl shadow-black/50 ${className}`}
    />
  );
}

export default function RentalsScalePage() {
  return (
    <div className={`${legible.className} min-h-screen bg-[#0B1424] text-white`}>
      {/* ── Hook ── */}
      <header className="bg-[radial-gradient(ellipse_at_top,#1B2B4A_0%,#0B1424_65%)]">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <Link href="/login?redirect=/rentals/dashboard" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
              Sign in
            </Link>
          </nav>

          <div className="mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <p className="text-sm font-black uppercase tracking-[0.2em] text-[#C3CEDD]">For high-volume tote rental operators</p>
              <h1 className="mt-4 text-[44px] font-black uppercase leading-[0.98] tracking-tight sm:text-[68px]">
                Under <span className={yellow}>75 bookings</span> a month?
                <span className="mt-2 block">
                  <span className={yellow}>Keep</span> scrolling.
                </span>
              </h1>
              <p className="mt-6 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                Storage-Network.app isn&apos;t a starter booking form. It&apos;s built for moving-tote rental operators who are <b className="text-white">already moving volume</b> and want to scale.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#offer" className={cta}>
                  I&apos;m doing 75+ <ArrowRight className="h-5 w-5" />
                </a>
                <a href="#platform" className={ghost}>
                  What it runs
                </a>
              </div>
            </div>
            <div className="mx-auto w-full max-w-[340px] lg:max-w-[380px]">
              <Screen name="home" alt="The Storage Network dashboard for a tote rental business" className="rotate-[2deg]" />
            </div>
          </div>
        </div>
      </header>

      {/* ── What it runs ── */}
      <section id="platform" aria-labelledby="platform-title" className="border-t border-white/5">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <h2 id="platform-title" className={h2}>
            Built for <span className={yellow}>scaling</span> and <span className={yellow}>high volume.</span>
          </h2>
          <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#C3CEDD]">Everything a busy tote rental operation runs on, in one app.</p>
          <ul className="mt-12 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {RUNS.map((r) => (
              <li key={r.title} className="flex flex-col">
                <div className="mx-auto w-full max-w-[300px]">
                  <Screen name={r.shot} alt={r.alt} />
                </div>
                <h3 className="mt-6 flex items-center gap-2.5 text-xl font-black">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-[#FFC42E] text-[#0B1424]">{r.icon}</span>
                  {r.title}
                </h3>
                <p className="mt-2 text-lg leading-relaxed text-[#C3CEDD]">{r.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── The supercar ── */}
      <section aria-labelledby="max-title" className="bg-[#08101D]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_0.8fr]">
          <div>
            <h2 id="max-title" className={h2}>
              It&apos;s like driving a <span className={yellow}>supercar</span> on city streets.
            </h2>
            <p className="mt-5 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
              <b className="text-white">MAX with Marketing</b> works at any size: we find the customers and your booking site takes the order. The more totes and open days you have, the more of it you can use. At 75+ bookings a month, you have the room to open it up.
            </p>
            <p className="mt-8 text-sm font-black uppercase tracking-[0.2em] text-[#FFC42E]">MAX with Marketing: your lead generator, outreach manager and sales team, on autopilot</p>
            <ul className="mt-4 space-y-3">
              {MAX.map((m) => (
                <li key={m} className="flex gap-3 text-lg leading-snug">
                  <Check className="mt-0.5 h-6 w-6 flex-none text-[#FFC42E]" aria-hidden />
                  <span>{m}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-lg font-bold">You run the totes. We bring the customers.</p>
          </div>
          <div className="mx-auto w-full max-w-[320px]">
            <Screen name="max" alt="A MAX lead who's ready to book, with their move date and how to reach them" />
          </div>
        </div>
      </section>

      {/* ── The offer ── */}
      <section id="offer" aria-labelledby="offer-title" className="scroll-mt-4">
        <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:py-24">
          <p className="text-sm font-black uppercase tracking-[0.2em] text-[#C3CEDD]">Already pushing volume?</p>
          <h2 id="offer-title" className={`${h2} mt-3`}>
            <span className={yellow}>MAX with Marketing</span>: half off your first month.
          </h2>
          <p className="mt-4 text-xl text-[#C3CEDD]">
            {FIRST} your first month. Then {MONTH}/month, or {YEAR}/year. Your Storage Network plan is included, so there&apos;s nothing else to pay.
          </p>
          <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link href="/rentals/join?plan=max" className={cta}>
              Start my business <ArrowRight className="h-5 w-5" />
            </Link>
            <Link href="/rentals/dashboard?max=open" className={ghost}>
              Already on Storage Network? Turn it on
            </Link>
          </div>
          <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-[#8A98AD]">
            Half off applies to a business&apos;s first monthly MAX with Marketing subscription. When it starts, your own monthly plan stops and the unused days are credited, so you never pay for both. Cancel any time.
          </p>
        </div>
      </section>

      {/* ── Not there yet ── */}
      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-10 sm:flex-row sm:items-center">
          <p className="text-lg text-[#C3CEDD]">
            Not at 75 yet?{" "}
            <Link href="/rentals" className="font-bold text-white underline underline-offset-4 hover:text-[#FFC42E]">
              Start with the basics
            </Link>
            . Only want leads for your own website?{" "}
            <Link href="/max" className="font-bold text-white underline underline-offset-4 hover:text-[#FFC42E]">
              See Leads Only
            </Link>
            .
          </p>
          <p className="text-sm text-[#8A98AD]">© {new Date().getFullYear()} Storage Network · storage-network.app</p>
        </div>
      </footer>
    </div>
  );
}
