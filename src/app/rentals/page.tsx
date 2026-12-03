import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import QRCode from "react-qr-code";
import { legible } from "@/app/fonts/legible";
import { INTRO_OFFER, PER_BOOKING_FEE_PERCENT, TOTES_ADDON_PRICE_CENTS, TOTE_BUSINESS_PLANS, feePercent, formatCents, introCents } from "@/lib/tote-business";
import { INSTALLER_FEE_BASE_CENTS, INSTALLER_FEE_PER_TOTE_CENTS } from "@/lib/realtor-fulfillment-payout";
import { encodeToteSerial, formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import { Flyer, RentLabel, type KitBrand } from "./(authed)/kit/BrandingKit";
import AddressBuilder from "./AddressBuilder";
import StickyStart from "./StickyStart";
import EarningsSlider from "./EarningsSlider";
import Pyramid from "@/components/tote-blueprint/Pyramid";
import { BLUEPRINT, BLUEPRINT_FREE_UNTIL_LABEL, BLUEPRINT_PRICE_CENTS, BLUEPRINT_STEPS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals — sells the tote rental business in a box, and gets out of the
// way. One idea per section, a headline and a line or two each:
//   the box (packing slip) → the network that feeds itself (loop) → the
//   back office it replaces → the marketing kit, printed for real → four
//   steps → plans → the tote manager → questions → start.
// ═══════════════════════════════════════════════════════════════════════════

const city = TOTE_BUSINESS_PLANS.network;
const own = TOTE_BUSINESS_PLANS.own_brand;
const giftPay = INSTALLER_FEE_BASE_CENTS + INSTALLER_FEE_PER_TOTE_CENTS * 30;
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

// The Blueprint's free offer ends on a date: re-render hourly so it ends on time.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Start a tote rental business | Storage Network",
  description: `A tote rental business in a box: booking site, payments, scheduling, customer emails, printed marketing and a network that sends you customers. Bring the totes and a vehicle. From ${formatCents(own.priceCents)}/month, or ${PER_BOOKING_FEE_PERCENT}% per booking.`,
  alternates: { canonical: "/rentals" },
};

const IN_THE_BOX = [
  "Your booking site, live today",
  "Card payments, straight to you",
  "Bookings, drop-offs and pickups on one dashboard",
  "Customer emails sent for you",
  "Flyers, tote labels and QR codes",
  "Customers from the whole network",
];

const CHORES: [string, string][] = [
  ["Build a website", "Live the minute you sign up"],
  ["Chase payments", "Paid by card when they book"],
  ["Juggle dates in texts", "One dashboard for every drop-off and pickup"],
  ["Write confirmations", "Sent automatically, in your name"],
  ["Design flyers", "Your kit prints itself"],
];

type Cell = string | boolean;
const COMPARE: [string, Cell, Cell][] = [
  ["Your booking site", "yourcity.storage-network.app", "yourname.storage-network.app"],
  ["Name customers see", "Storage Network + your city", "Your business name"],
  ["Logo and colors", "Storage Network's", "Yours"],
  ["Link to your own website", false, true],
  ["Bookings, payments, dashboard", true, true],
  ["Network referrals and realtor jobs", true, true],
];

// What a deduction is worth: 22% federal bracket plus self-employment tax
// (15.3% on 92.35% of earnings) comes to about a third of each dollar.
const TAX_BACK = 1 / 3;
const afterTax = (cents: number) => Math.round((cents * (1 - TAX_BACK)) / 100) * 100;

const FAQ: [string, string][] = [
  ["What do I need to start?", "Totes and a vehicle. Everything else is here."],
  ["Who gets the money?", `You. Payments go to your own Stripe account. On a monthly plan we take no cut; with per-booking pricing we take ${PER_BOOKING_FEE_PERCENT}% of each booking instead of a monthly fee. Stripe's card fee applies either way.`],
  ["Is there a contract?", `No. ${formatCents(city.priceCents)} or ${formatCents(own.priceCents)} a month, or ${PER_BOOKING_FEE_PERCENT}% per booking with no monthly fee. Cancel from your dashboard. No setup fee.`],
  ["What's the intro offer?", `New businesses pay half for their first ${INTRO_OFFER.months} months: ${formatCents(introCents(city.priceCents))} or ${formatCents(introCents(own.priceCents))} a month, or ${feePercent(true)}% per booking. The tote manager is half price too. It's applied for you.`],
  ["Can I switch between monthly and per booking?", "Yes, once every 3 months. Moving to per booking, your plan runs to the end of the month you've paid for."],
  [
    "Is it tax deductible?",
    "Yes. Your plan, the tote manager and the per-booking fee are business expenses, with no yearly cap. A deduction lowers your taxes rather than refunding the cost: at a 22% bracket plus self-employment tax, about a third comes back. Ask your tax pro what applies to you.",
  ],
  ["Can I set it up before paying?", "Yes. Build your site and preview it, then pick monthly or per-booking pricing when you're ready for bookings."],
];

/** "$119 → $59.50/month, first 3 months" */
function IntroPrice({ cents, dark }: { cents: number; dark?: boolean }) {
  const muted = dark ? "text-[#C3CEDD]" : "text-[#56657B]";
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

/** The network as a loop: every business sends customers around to the next. */
function Loop() {
  const nodes: [string, string, number, number][] = [
    ["Homeowners", "moving in and out", 160, 34],
    ["Rack installers", "organize the new place", 300, 160],
    ["Realtors", "gift totes at closing", 160, 286],
    ["Tote rentals", "you", 20, 160],
  ];
  return (
    <svg viewBox="-60 0 440 320" className="mx-auto w-full max-w-md" role="img" aria-label="Homeowners, rack installers, realtors and tote rental businesses send customers to each other in a loop">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#FFC42E" />
        </marker>
        <clipPath id="hub">
          <circle cx="160" cy="160" r="42" />
        </clipPath>
      </defs>
      <circle cx="160" cy="160" r="118" fill="none" stroke="#2A3D5E" strokeWidth="2" strokeDasharray="6 8" />
      {[
        "M 236 70 A 118 118 0 0 1 270 112",
        "M 270 208 A 118 118 0 0 1 236 250",
        "M 84 250 A 118 118 0 0 1 50 208",
        "M 50 112 A 118 118 0 0 1 84 70",
      ].map((d) => (
        <path key={d} d={d} fill="none" stroke="#FFC42E" strokeWidth="4" markerEnd="url(#arrow)" />
      ))}
      <image href="/Header_avatar_logo.png" x="118" y="118" width="84" height="84" clipPath="url(#hub)" />
      {nodes.map(([label, sub, x, y]) => {
        const you = sub === "you";
        return (
          <g key={label}>
            <rect x={x - 68} y={y - 26} width="136" height="52" rx="12" fill={you ? "#FFC42E" : "#15243A"} stroke={you ? "#FFC42E" : "#2A3D5E"} strokeWidth="2" />
            <text x={x} y={y - 3} textAnchor="middle" fontSize="15" fontWeight="800" fill={you ? "#0E1A2B" : "#FFFFFF"}>
              {label}
            </text>
            <text x={x} y={y + 15} textAnchor="middle" fontSize="11.5" fill={you ? "#0E1A2B" : "#C3CEDD"}>
              {you ? "that's you" : sub}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const cta =
  "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const h2 = "text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]";
const lede = "mt-3 max-w-xl text-xl leading-relaxed";

export default function RentalsSalesPage() {
  const blueprintFree = blueprintFreeForBusinesses();
  const faq: [string, string][] = [
    ...FAQ.slice(0, -1),
    [
      "What's the Business Blueprint?",
      `Our step-by-step playbook for starting and growing a tote rental business: ${BLUEPRINT.length} levels, with local resources for your city. It's ${formatCents(BLUEPRINT_PRICE_CENTS)}${blueprintFree ? `, and free for businesses on Storage Network through ${BLUEPRINT_FREE_UNTIL_LABEL}` : ""}.`,
    ],
    ...FAQ.slice(-1),
  ];
  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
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
              <Link href="/login?redirect=/rentals/dashboard" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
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
                <br />
                You deliver totes.
                <span className="block text-[#FFC42E]">Lots of totes.</span>
              </h1>
              <p className={`${lede} text-[#C3CEDD]`}>Your booking site, payments, scheduling and customer emails, all handled. Bring the totes and a vehicle.</p>
              <AddressBuilder />
            </div>

            <figure className="rounded-2xl bg-white p-6 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] sm:p-8 lg:rotate-[1.2deg]">
              <div className="flex items-start justify-between gap-4 border-b-2 border-dashed border-[#C9D3E0] pb-4">
                <div>
                  <p className="text-sm font-semibold text-[#56657B]">Packing slip</p>
                  <p className="text-2xl font-extrabold leading-tight">Your tote rental business</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/Header_avatar_logo.png" alt="" className="h-14 w-14 shrink-0 rounded-full" />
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
        {/* ── The network that feeds itself ── */}
        <section className="border-t border-[#2A3D5E] bg-[#0E1A2B] text-white" aria-labelledby="loop">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 id="loop" className={h2}>
                A network that feeds itself.
              </h2>
              <p className={`${lede} text-[#C3CEDD]`}>
                Homeowners, rack installers, realtors and tote rentals all serve the same moves. Every customer one of them helps is offered the others,
                and keeps being offered them after the job.
              </p>
              <p className="mt-5 max-w-xl text-lg text-[#C3CEDD]">
                Realtor closing gifts in your area come straight to you: a 30-tote gift pays <strong className="text-white">{formatCents(giftPay)}</strong>.
              </p>
            </div>
            <Loop />
          </div>
        </section>

        {/* ── The back office ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="office">
          <h2 id="office" className={`${h2} max-w-2xl`}>
            The back office runs itself.
          </h2>
          <ul className="mt-10 grid gap-x-10 sm:grid-cols-2">
            {CHORES.map(([chore, done]) => (
              <li key={chore} className="flex items-baseline gap-4 border-b border-[#DCE3EC] py-4 text-lg">
                <span className="w-40 shrink-0 text-[#56657B] line-through decoration-[#C9D3E0] decoration-2 sm:w-44">{chore}</span>
                <span className="font-semibold">{done}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* ── The kit, printed for real ── */}
        <section className="bg-white" aria-labelledby="kit">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_1.3fr] lg:items-center">
            <div>
              <h2 id="kit" className={h2}>
                Your marketing, printed on day one.
              </h2>
              <p className={`${lede} text-[#3F5068]`}>A flyer with your booking QR code and labels for every tote, generated from your business. Print and go.</p>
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

        {/* ── Four steps (a real sequence) ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="start">
          <h2 id="start" className={h2}>
            Open in an afternoon.
          </h2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {["Claim your city", "Set your prices", "Connect Stripe and go live", "Print your kit, share your link"].map((title, i) => (
              <li key={title} className="flex items-center gap-4 lg:block">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0E1A2B] text-xl font-extrabold text-[#FFC42E] tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <p className="text-xl font-extrabold lg:mt-4">{title}</p>
              </li>
            ))}
          </ol>
          <Link href="/rentals/join" className={`${cta} mt-10`}>
            Start my tote business
          </Link>
        </section>

        {/* ── What you keep ── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="earn">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="earn" className={`${h2} max-w-2xl`}>
              Slide to see what you keep.
            </h2>
            <p className={`${lede} mb-10 text-[#C3CEDD]`}>Start with 30 totes. Watch them pay for themselves.</p>
            <EarningsSlider />
          </div>
        </section>

        {/* ── Plans ── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="plans">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <p className="inline-flex items-center rounded-full bg-[#FFC42E] px-4 py-1.5 text-lg font-extrabold text-[#0E1A2B]">
              New businesses: {INTRO_OFFER.percentOff}% off your first {INTRO_OFFER.months} months
            </p>
            <h2 id="plans" className={`${h2} mt-4`}>
              Two plans. Pay monthly, or per booking.
            </h2>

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
                    <IntroPrice cents={p.priceCents} dark={col === 1} />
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
                          <IntroPrice cents={p.priceCents} dark={i === 0} />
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
                  <s className="text-3xl font-bold tabular-nums text-[#56657B]" aria-label={`was ${PER_BOOKING_FEE_PERCENT}%`}>
                    {PER_BOOKING_FEE_PERCENT}%
                  </s>
                  <span className="text-[56px] font-extrabold leading-none tabular-nums">{feePercent(true)}%</span>
                  <span className="text-lg font-semibold text-[#56657B]">per booking</span>
                </span>
                <span className="mt-1 block font-semibold text-[#56657B]">
                  First {INTRO_OFFER.months} months, then {PER_BOOKING_FEE_PERCENT}%
                </span>
              </p>
              <p className="text-lg leading-relaxed text-[#3F5068]">
                <strong className="text-[#0E1A2B]">Rather not pay monthly?</strong> Pick per-booking pricing on either plan. No monthly fee: our cut comes out of the
                customer&apos;s card payment instead. You can switch between monthly and per booking once every 3 months.
              </p>
            </div>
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
                    ["Tote manager", TOTES_ADDON_PRICE_CENTS, "/month"],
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

        {/* ── Tote manager add-on ── */}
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
              Add it for <s className="font-semibold text-[#56657B]">{formatCents(TOTES_ADDON_PRICE_CENTS)}</s> {formatCents(introCents(TOTES_ADDON_PRICE_CENTS))}/month for your
              first {INTRO_OFFER.months} months, then {formatCents(TOTES_ADDON_PRICE_CENTS)}. On either plan.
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
                <span className="text-lg font-semibold text-[#C3CEDD]">
                  {blueprintFree ? `on its own. Free when you start your business, through ${BLUEPRINT_FREE_UNTIL_LABEL}.` : "one time"}
                </span>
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
            <h2 className={`${h2} max-w-3xl`}>Your totes. Your truck. Our whole system.</h2>
            <Link href="/rentals/join" className={`${cta} mt-8`}>
              Start my tote business
            </Link>
          </div>
        </section>
      </main>

      <StickyStart />
    </div>
  );
}
