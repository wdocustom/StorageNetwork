import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { TOTES_ADDON_PRICE_CENTS, TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";
import { INSTALLER_FEE_BASE_CENTS, INSTALLER_FEE_PER_TOTE_CENTS } from "@/lib/realtor-fulfillment-payout";
import QRCode from "react-qr-code";
import { encodeToteSerial, formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import AddressBuilder from "./AddressBuilder";
import StickyStart from "./StickyStart";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals — sells the tote rental "business in a box". The hero is the box
// itself: a packing slip of everything Storage Network ships (checked off)
// and the two things the owner brings (totes and a vehicle). Then where the
// work comes from, the admin it replaces, four steps to start, the plans,
// the tote manager add-on, a word to tote rack installers, questions.
// ═══════════════════════════════════════════════════════════════════════════

const city = TOTE_BUSINESS_PLANS.network;
const own = TOTE_BUSINESS_PLANS.own_brand;
const GIFT_EXAMPLE_TOTES = 30;
// A sample label (top of the code space, far from any code issued soon)
const SAMPLE_CODE = encodeToteSerial(1_000_000_000);
const giftPay = INSTALLER_FEE_BASE_CENTS + INSTALLER_FEE_PER_TOTE_CENTS * GIFT_EXAMPLE_TOTES;

export const metadata: Metadata = {
  title: "Start a tote rental business | Storage Network",
  description: `A tote rental business in a box: your booking site, payments, scheduling, customer emails, branding kit and work sent your way. Bring the totes and a vehicle. From ${formatCents(own.priceCents)}/month.`,
  alternates: { canonical: "/rentals" },
};

const IN_THE_BOX = [
  "Your booking site, live today",
  "Packages and prices, set your way",
  "Card payments, straight to you",
  "Every drop-off and pickup on one dashboard",
  "Customer emails sent for you",
  "Service area by radius",
  "Printable flyers and tote labels",
  "Realtor closing-gift jobs in your area",
];

const CHORES: [string, string][] = [
  ["Building a website and a booking form", "Your booking site is live the minute you sign up, under the Storage Network name in your city or your own."],
  ["Chasing payments and deposits", "Customers pay by card when they book, into your own Stripe account. Cancel a booking and the refund goes out for you."],
  ["Juggling dates in texts and a notebook", "Every request lands on one dashboard with the address, dates and notes. Confirm, mark delivered, mark picked up."],
  ["Writing confirmations and follow-ups", "Customers get their booking, confirmation and cancellation emails automatically, from your name."],
  ["Figuring out who's in range", "Set a home ZIP and a radius. Customers outside it are told before they book."],
  ["Designing flyers and stickers", "Your branding kit prints itself: a flyer with your booking QR code and labels for your totes."],
  ["Finding customers from scratch", "Storage Network markets to homeowners, realtors, installers and moving companies, and routes work to you."],
];

const CHANNELS: [string, string][] = [
  ["Homeowners", "People moving find tote rentals through the network and book on your site."],
  ["Realtors", `Realtors send clients tote rentals as closing gifts. Jobs in your area come to you: a ${GIFT_EXAMPLE_TOTES}-tote gift pays ${formatCents(giftPay)}.`],
  ["Tote rack installers", "Installers already working with homeowners across the network point moving customers your way."],
  ["Moving companies", "Movers whose customers need totes before the truck arrives."],
];

const STEPS: [string, string][] = [
  ["Claim your city", "Pick your plan and your web address. Two minutes."],
  ["Set your packages", "Starter packages are already filled in. Change the tote counts and prices to yours."],
  ["Connect Stripe and go live", "Subscribe, connect payouts, and your booking site is open for business."],
  ["Print your kit and share your link", "Flyers, tote labels and a QR code for your truck. Then take bookings."],
];

type Cell = string | boolean;
const COMPARE: [string, Cell, Cell][] = [
  ["Your booking site", "yourcity.storage-network.app", "yourname.storage-network.app"],
  ["Name your customers see", "Storage Network + your city", "Your business name"],
  ["Logo and colors", "Storage Network's", "Yours"],
  ["Link to your own website", false, true],
  ["Bookings, payments, dashboard", true, true],
  ["Service area, branding kit", true, true],
  ["Realtor closing-gift jobs", true, true],
];

const FAQ: [string, string][] = [
  ["What do I need to start?", "Totes and a vehicle to deliver them. Storage Network is everything else: the booking site, payments, scheduling, customer emails and marketing material."],
  ["Who gets the money?", "You do. Customers pay into your own Stripe account, and Storage Network takes no cut of your bookings. Stripe's standard card fee applies."],
  ["What does it cost?", `${formatCents(city.priceCents)} a month for a Storage Network city site, or ${formatCents(own.priceCents)} a month under your own name. The tote manager is ${formatCents(TOTES_ADDON_PRICE_CENTS)} a month on top, if you want it. Month to month, no setup fee; cancel from your dashboard.`],
  ["Can I try it before paying?", "Yes. Create your site, set your packages and preview it. You subscribe when you're ready to take bookings."],
  ["I already install tote racks on Storage Network.", "Sign in with the same account and add your rental business. Your service area carries over, and if Stripe is connected you can take payments right away."],
  ["I already have a website.", "Pick the own-brand plan: your logo and colors on your booking site, linked from your website. Point your site's booking button at it."],
];

function Mark({ v }: { v: Cell }) {
  if (v === true) return <Check className="h-6 w-6 text-[#0E1A2B]" aria-label="Included" />;
  if (v === false) return <Minus className="h-6 w-6 text-[#9AA7B8]" aria-label="Not included" />;
  return <span>{v}</span>;
}

const cta =
  "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const h2 = "text-[30px] font-extrabold leading-tight tracking-tight sm:text-[42px]";

export default function RentalsSalesPage() {
  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* ── Hero: the box ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <div className="flex items-center gap-5">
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
              <h1 className="text-[42px] font-extrabold leading-[1.02] tracking-tight sm:text-[64px]">
                A tote rental business, ready to take bookings today.
              </h1>
              <p className="mt-5 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                Not a guide or a PDF. The booking site, payments, scheduling, customer emails, marketing and the work itself. Bring the totes and a
                vehicle; we run the rest.
              </p>
              <AddressBuilder />
            </div>

            {/* The packing slip */}
            <figure className="relative rotate-0 rounded-2xl bg-white p-6 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] sm:p-8 lg:rotate-[1.2deg]">
              <div className="flex items-start justify-between gap-4 border-b-2 border-dashed border-[#C9D3E0] pb-4">
                <div>
                  <p className="text-sm font-semibold text-[#56657B]">Packing slip</p>
                  <p className="text-2xl font-extrabold leading-tight">Your tote rental business</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/Header_avatar_logo.png" alt="" className="h-14 w-14 shrink-0 rounded-full" />
              </div>
              <p className="mt-4 font-bold">In the box</p>
              <ul className="mt-2 space-y-2.5">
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
                <p className="mt-1 text-lg text-[#C3CEDD]">Moving totes and a vehicle to deliver them.</p>
              </div>
            </figure>
          </div>
        </div>
      </header>

      <main>
        {/* ── Where the work comes from ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="work">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 id="work" className={h2}>
                Work comes to you.
              </h2>
              <p className="mt-4 max-w-md text-lg leading-relaxed text-[#3F5068]">
                Storage Network is already in front of the people who send moving business: homeowners, realtors, installers and moving companies. We
                market the network and route bookings to the rental business in each area.
              </p>
            </div>
            <dl className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
              {CHANNELS.map(([who, what]) => (
                <div key={who} className="border-t-4 border-[#FFC42E] pt-4">
                  <dt className="text-xl font-extrabold">{who}</dt>
                  <dd className="mt-1 text-lg leading-relaxed text-[#3F5068]">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ── The admin it replaces ── */}
        <section className="bg-white" aria-labelledby="office">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="office" className={`${h2} max-w-3xl`}>
              The back office runs itself, so you can drive.
            </h2>
            <div className="mt-10 overflow-hidden rounded-2xl border-2 border-[#0E1A2B]">
              <div className="hidden grid-cols-[1fr_1.4fr] bg-[#0E1A2B] text-white sm:grid">
                <p className="p-4 text-lg font-bold text-[#C3CEDD]">The usual way</p>
                <p className="p-4 text-lg font-bold">With Storage Network</p>
              </div>
              <ul className="divide-y divide-[#DCE3EC]">
                {CHORES.map(([chore, done]) => (
                  <li key={chore} className="grid sm:grid-cols-[1fr_1.4fr]">
                    <p className="px-4 pt-4 text-lg font-semibold text-[#56657B] line-through decoration-[#C9D3E0] decoration-2 sm:py-5">{chore}</p>
                    <p className="flex items-start gap-3 px-4 pb-4 pt-2 text-lg leading-relaxed sm:py-5">
                      <Check className="mt-1 h-5 w-5 shrink-0 text-[#0E1A2B]" strokeWidth={3} aria-hidden />
                      {done}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── Four steps (a real sequence) ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="start">
          <h2 id="start" className={h2}>
            Open for business in an afternoon.
          </h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, body], i) => (
              <li key={title}>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0E1A2B] text-xl font-extrabold text-[#FFC42E] tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-4 text-xl font-extrabold">{title}</h3>
                <p className="mt-1 text-lg leading-relaxed text-[#3F5068]">{body}</p>
              </li>
            ))}
          </ol>
          <Link href="/rentals/join" className={`${cta} mt-10`}>
            Start my tote business
          </Link>
        </section>

        {/* ── Plans ── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="plans">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="plans" className={h2}>
              Pick how you show up.
            </h2>
            <p className="mt-3 max-w-2xl text-lg leading-relaxed text-[#3F5068]">
              Run as Storage Network in your city, or under your own name. Same software, same work sent your way. Month to month.
            </p>

            {/* Phones: one plan above the other */}
            <div className="mt-10 space-y-5 sm:hidden">
              {(
                [
                  [city, 1, "/rentals/join?plan=network", "Start a city site"],
                  [own, 2, "/rentals/join?plan=own_brand", "Use my own brand"],
                ] as const
              ).map(([p, col, href, label]) => (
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
                    className={`mt-5 flex min-h-12 items-center justify-center rounded-xl text-lg font-extrabold ${
                      col === 1 ? "bg-[#FFC42E] text-[#0E1A2B]" : "border-2 border-[#0E1A2B]"
                    }`}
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
          </div>
        </section>

        {/* ── Tote manager add-on ── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="totes">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <h2 id="totes" className={h2}>
                Give every customer a move they can search.
              </h2>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#C3CEDD]">
                Add the tote manager and every tote you own gets its own QR label. Scan totes out as you load an order, and always know which are on the
                shelf and who has the rest.
              </p>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#C3CEDD]">
                Your customers scan the same labels to catalog their move: snap a photo of what&apos;s inside and the list writes itself, sorted by room.
                Unpacking, they search &ldquo;coffee maker&rdquo; and see exactly which tote it&apos;s in. It&apos;s the reason they rent from you again.
              </p>
              <p className="mt-6 text-lg font-bold">
                Tote manager: {formatCents(TOTES_ADDON_PRICE_CENTS)}/month on either plan. Customer cataloging is available once it&apos;s on.
              </p>
            </div>
            {/* A tote label, as it prints */}
            <div className="mx-auto w-full max-w-sm rounded-2xl bg-white p-5 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)]" aria-hidden>
              <div className="flex items-center gap-4">
                <div className="h-28 w-28 shrink-0">
                  <QRCode value={toteQrUrl(SAMPLE_CODE)} size={256} level="M" style={{ width: "100%", height: "auto" }} />
                </div>
                <div>
                  <p className="text-2xl font-black tracking-wider">{formatToteCode(SAMPLE_CODE)}</p>
                  <p className="font-semibold">Large 27-gal</p>
                  <p className="text-sm text-[#56657B]">Scan to track what&apos;s inside</p>
                </div>
              </div>
              <div className="mt-4 rounded-xl bg-[#F5F7FA] p-3">
                <p className="text-sm font-bold text-[#56657B]">Kitchen: baking supplies</p>
                <p className="mt-1">Mixing bowls ×3, stand mixer, measuring cups</p>
              </div>
            </div>
          </div>
        </section>

        {/* ── For installers ── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20" aria-labelledby="installers">
          <div className="rounded-2xl border-2 border-[#0E1A2B] bg-[#FFC42E] p-6 sm:p-10">
            <h2 id="installers" className="text-[26px] font-extrabold leading-tight sm:text-[34px]">
              Already install tote racks? Rent the totes too.
            </h2>
            <p className="mt-3 max-w-2xl text-lg leading-relaxed">
              Moving customers become rack customers, and rack customers move. Add a rental business to your Storage Network account: your service area
              and Stripe payouts carry over.
            </p>
            <Link href="/rentals/join" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-[#0E1A2B] px-6 text-lg font-extrabold text-white hover:bg-[#15243A]">
              Add tote rentals to my account
            </Link>
          </div>
        </section>

        {/* ── Questions ── */}
        <section className="mx-auto max-w-3xl px-4 pb-16 sm:pb-24" aria-labelledby="faq">
          <h2 id="faq" className={h2}>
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
          <div className="mx-auto max-w-6xl px-4 pb-28 pt-16 sm:py-24">
            <h2 className={`${h2} max-w-3xl`}>Your totes. Your truck. Our whole system.</h2>
            <p className="mt-4 max-w-xl text-lg text-[#C3CEDD]">Set up your site free. Subscribe when you&apos;re ready to take bookings.</p>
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
