import type { Metadata } from "next";
import Link from "next/link";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { Check, Minus } from "lucide-react";
import { TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";
import { INSTALLER_FEE_BASE_CENTS, INSTALLER_FEE_PER_TOTE_CENTS } from "@/lib/realtor-fulfillment-payout";
import AddressBuilder from "./AddressBuilder";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals — the sales page for tote rental businesses. The hero is the
// product: type your city, see your booking site's address. Then how a
// booking works, what's in the dashboard, the two plans side by side, what
// realtor gift jobs pay, and the questions owners ask.
// ═══════════════════════════════════════════════════════════════════════════

const legible = Atkinson_Hyperlegible_Next({ subsets: ["latin"], weight: ["400", "600", "700", "800"], display: "swap", adjustFontFallback: false });

const city = TOTE_BUSINESS_PLANS.network;
const own = TOTE_BUSINESS_PLANS.own_brand;
const GIFT_EXAMPLE_TOTES = 30;
const giftPay = (totes: number) => INSTALLER_FEE_BASE_CENTS + INSTALLER_FEE_PER_TOTE_CENTS * totes;

export const metadata: Metadata = {
  title: "Booking site for tote rental businesses | Storage Network",
  description: `Your own moving-tote booking site, ready today. Set packages and prices, take card payments into your own Stripe account, and run every drop-off and pickup from one dashboard. From ${formatCents(own.priceCents)}/month.`,
  alternates: { canonical: "/rentals" },
};

const STEPS = [
  ["Your customer books", "They pick a package, how long they need it, a drop-off date and their address on your booking site."],
  ["They pay, or you confirm", "Turn on card payments and they pay as they book, straight into your Stripe account. Or take requests and collect your way."],
  ["You drop the totes off", "The booking is on your dashboard with the address, dates and their notes. Mark it delivered."],
  ["You pick them up", "Pickup date is set by the rental length. Mark it picked up and the totes are back in your stock."],
] as const;

const FEATURES = [
  ["Packages and prices", "Your tote counts, your rental lengths, your prices. Change them any time; past bookings keep the price they were booked at."],
  ["Bookings", "New requests, this week's drop-offs and pickups, and everything you've been booked for, with the customer's phone and email a tap away."],
  ["Service area", "A home ZIP and a radius, 5 to 85 miles. Customers outside it are told before they book. Already a builder here? Your area carries over."],
  ["Card payments", "Customers pay when they book, into your own Stripe account. Storage Network takes no cut; Stripe's standard card fee applies. Cancel a booking and they're refunded."],
  ["Realtor closing gifts", "Realtors on Storage Network gift tote rentals to their clients. Opt in and the jobs in your area come to you, paid per rental."],
] as const;

type Cell = string | boolean;
const COMPARE: [string, Cell, Cell][] = [
  ["Your booking site", "yourcity.storage-network.app", "yourname.storage-network.app"],
  ["Name your customers see", "Storage Network + your city", "Your business name"],
  ["Logo and colors", "Storage Network's", "Yours"],
  ["Link to your own website", false, true],
  ["Packages and prices you set", true, true],
  ["Bookings dashboard", true, true],
  ["Card payments into your Stripe", true, true],
  ["Service area by radius", true, true],
  ["Realtor closing-gift jobs", true, true],
];

const FAQ = [
  ["Do I need a website?", "No. Your booking site is ready the moment you sign up. If you already have a site, the own-brand plan links to it, and your site's “Book now” button can point to your booking site."],
  ["Who gets the money?", "You do. Card payments go into your own Stripe account and Storage Network takes no cut of your bookings. You can also skip online payment and collect your own way."],
  ["What does it cost?", `${formatCents(city.priceCents)} a month for a Storage Network city site, or ${formatCents(own.priceCents)} a month under your own name. Billed monthly, no setup fee. Cancel from the billing page in your dashboard.`],
  ["Can I set it up before paying?", "Yes. Create your site, set your packages and preview it. You subscribe when you're ready to go live."],
  ["I already build racks on Storage Network.", "Sign in with the same account and add your rental business. Your service area copies over, and if Stripe is connected, you're ready to take payments."],
] as const;

function Mark({ v }: { v: Cell }) {
  if (v === true) return <Check className="h-6 w-6 text-[#0E1A2B]" aria-label="Included" />;
  if (v === false) return <Minus className="h-6 w-6 text-[#9AA7B8]" aria-label="Not included" />;
  return <span>{v}</span>;
}

export default function RentalsSalesPage() {
  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* ── Hero: the product, named after the visitor's city ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" className="text-lg font-extrabold tracking-tight">
              Storage Network
            </Link>
            <Link href="/login?redirect=/rentals/dashboard" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
              Sign in
            </Link>
          </nav>
          <h1 className="mt-12 max-w-3xl text-[40px] font-extrabold leading-[1.05] tracking-tight sm:mt-16 sm:text-[64px]">
            Rent moving totes from your own booking site.
          </h1>
          <p className="mt-5 max-w-2xl text-xl leading-relaxed text-[#C3CEDD] sm:text-[22px]">
            Your packages, your prices, card payments into your own Stripe account, and every drop-off and pickup in one dashboard. Live today, from{" "}
            {formatCents(own.priceCents)} a month.
          </p>
          <AddressBuilder />
        </div>
      </header>

      <main>
        {/* ── How a booking works (a real sequence) ── */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:py-20" aria-labelledby="how">
          <h2 id="how" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
            How a booking works
          </h2>
          <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FFC42E] text-xl font-extrabold tabular-nums"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-xl font-bold">{title}</h3>
                  <p className="mt-1 max-w-md text-lg leading-relaxed text-[#3F5068]">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ── What's in the dashboard ── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="dashboard">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:py-20">
            <h2 id="dashboard" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
              Everything runs from one dashboard
            </h2>
            <dl className="mt-10 divide-y divide-[#DCE3EC]">
              {FEATURES.map(([term, desc]) => (
                <div key={term} className="grid gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:gap-8">
                  <dt className="text-xl font-bold">{term}</dt>
                  <dd className="max-w-2xl text-lg leading-relaxed text-[#3F5068]">{desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ── Plans, side by side ── */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:py-20" aria-labelledby="plans">
          <h2 id="plans" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
            Two ways to run it
          </h2>
          <p className="mt-3 max-w-2xl text-lg leading-relaxed text-[#3F5068]">
            Run under the Storage Network name in your city, or under your own. Same dashboard, same features.
          </p>
          {/* Phones: each plan in full, one above the other */}
          <div className="mt-10 space-y-5 sm:hidden">
            {([
              [city, 1, "/rentals/join?plan=network", "Start a city site"],
              [own, 2, "/rentals/join?plan=own_brand", "Use my own brand"],
            ] as const).map(([p, col, href, cta]) => (
              <div key={p.name} className={`rounded-2xl border-2 border-[#0E1A2B] p-5 ${col === 1 ? "bg-[#0E1A2B] text-white" : "bg-white"}`}>
                <p className="text-xl font-extrabold">{p.name}</p>
                <p className="mt-1 text-[40px] font-extrabold leading-none tabular-nums">
                  {formatCents(p.priceCents)}
                  <span className={`text-lg font-semibold ${col === 1 ? "text-[#C3CEDD]" : "text-[#56657B]"}`}>/month</span>
                </p>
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
                  className={`mt-5 flex min-h-12 items-center justify-center rounded-xl text-lg font-extrabold focus:outline-none focus-visible:ring-4 ${
                    col === 1 ? "bg-[#FFC42E] text-[#0E1A2B] focus-visible:ring-[#FFC42E]/40" : "border-2 border-[#0E1A2B] focus-visible:ring-[#0E1A2B]/30"
                  }`}
                >
                  {cta}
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
                      <span className="mt-1 block text-[40px] font-extrabold leading-none tabular-nums">
                        {formatCents(p.priceCents)}
                        <span className={`text-lg font-semibold ${i === 0 ? "text-[#C3CEDD]" : "text-[#56657B]"}`}>/month</span>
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
                    <Link
                      href="/rentals/join?plan=network"
                      className="inline-flex min-h-12 items-center rounded-xl bg-[#FFC42E] px-5 text-lg font-extrabold hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40"
                    >
                      Start a city site
                    </Link>
                  </td>
                  <td className="p-5">
                    <Link
                      href="/rentals/join?plan=own_brand"
                      className="inline-flex min-h-12 items-center rounded-xl border-2 border-[#0E1A2B] px-5 text-lg font-extrabold hover:bg-[#0E1A2B] hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30"
                    >
                      Use my own brand
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* ── Realtor gift jobs, in real numbers ── */}
        <section className="bg-[#FFC42E]" aria-labelledby="gifts">
          <div className="mx-auto grid max-w-5xl gap-8 px-4 py-16 sm:grid-cols-[1fr_auto] sm:items-center sm:py-20">
            <div>
              <h2 id="gifts" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
                Jobs that come to you
              </h2>
              <p className="mt-3 max-w-xl text-lg leading-relaxed">
                Realtors on Storage Network send their clients tote rentals as closing gifts. Opt in, and the ones in your service area are routed to you.
                You drop off, you pick up, and you&apos;re paid {formatCents(INSTALLER_FEE_BASE_CENTS)} plus {formatCents(INSTALLER_FEE_PER_TOTE_CENTS)} a
                tote when the rental comes back.
              </p>
            </div>
            <div className="rounded-2xl bg-[#0E1A2B] p-6 text-white sm:w-72">
              <p className="text-lg text-[#C3CEDD]">A {GIFT_EXAMPLE_TOTES}-tote gift pays</p>
              <p className="mt-1 text-[56px] font-extrabold leading-none tabular-nums">{formatCents(giftPay(GIFT_EXAMPLE_TOTES))}</p>
              <p className="mt-2 text-base text-[#C3CEDD]">
                {formatCents(INSTALLER_FEE_BASE_CENTS)} + {GIFT_EXAMPLE_TOTES} × {formatCents(INSTALLER_FEE_PER_TOTE_CENTS)}, paid to your Stripe account
              </p>
            </div>
          </div>
        </section>

        {/* ── Questions ── */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:py-20" aria-labelledby="faq">
          <h2 id="faq" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
            Questions owners ask
          </h2>
          <div className="mt-8 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50">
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

        {/* ── Close ── */}
        <section className="bg-[#0E1A2B] text-white">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:py-20">
            <h2 className="max-w-2xl text-[30px] font-extrabold leading-tight sm:text-[40px]">Set up your booking site now. Subscribe when you go live.</h2>
            <Link
              href="/rentals/join"
              className="mt-8 inline-flex min-h-14 items-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40"
            >
              Create my booking site
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
