import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import { AUDIENCES, GROUP_LABEL, type AudienceGroup } from "@/lib/max-audiences";
import { MAX_CLIENT_INTRO, MAX_CLIENT_INTRO_LABEL, MAX_CLIENT_MONTHLY_CENTS, MAX_CLIENT_PRICE_LABEL } from "@/lib/max-clients";
import { MAX_MARKETING_MONTHLY_CENTS } from "@/lib/tote-business";
import MaxSignup from "./MaxSignup";
import LeadsPagePreview from "./LeadsPagePreview";

// /max — Leads Only: we find the customers, for tote rental businesses with their
// own website ($179/month). Sign-up and checkout in ./MaxSignup; each
// client's private leads page is /max/<token>. Pre-built: reading the address
// here would make every visit wait on the server (./MaxSignup reads it).

export const revalidate = 3600;

const TITLE = "Leads Only for tote rental businesses | Storage Network";
const DESCRIPTION = `We find people near you who are about to move, talk with them, and send you the ones ready to book. For tote rental businesses with their own website. ${MAX_CLIENT_PRICE_LABEL}, ${MAX_CLIENT_INTRO_LABEL}. Cancel anytime.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/max" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/max", type: "website", siteName: "Storage Network", locale: "en_US" },
};

const h2 = "text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]";

const MAX_FULL = `$${MAX_MARKETING_MONTHLY_CENTS / 100}`;

const STEPS = [
  {
    title: "We find them",
    body: "We look for people near you who are about to need totes: someone asking for moving boxes, a family under contract, a lease ending, a kitchen remodel. Plus the people who can send you customers.",
  },
  {
    title: "We talk with them",
    body: "We reply from Storage Network's own account, answer their questions, and work out their move date, home size and how many totes they need. Never as you, never by text.",
  },
  {
    title: "We hand you the ready ones",
    body: "When someone's ready to book, you get an email with their name, how to reach them, their move date, tote count and what matters to them. Call them, and they book on your website.",
  },
];

const FAQ: [string, string][] = [
  [
    "Do I have to use Storage Network for bookings?",
    "No. This is for businesses that already have their own website and booking. Customers book with you, on your site, at your prices.",
  ],
  [
    "How many leads will I get?",
    "It depends on your area and the time of year, so we don't promise a number. Every hand-off is on your private leads page, and you can cancel any month it isn't worth it.",
  ],
  [
    "Who reaches out, and how?",
    "We do, from Storage Network's own account, on public posts and in local groups. We never post as you, never text anyone, and don't email realtors on your behalf.",
  ],
  [
    "What's the difference from MAX with Marketing?",
    `We find customers with both. Leads Only sends them to your own website and has no booking site or dashboard. MAX with Marketing is ${MAX_FULL}/month and includes both, so customers pick dates, sign and pay online.`,
  ],
  ["How do I cancel?", "Open your leads page and use Manage billing at the bottom. It stops at the end of the month you've paid for."],
];

// The last question: what the full platform adds. Every item is something
// the app does today (see src/lib/rentals-fit.ts for the same rules).
const PLATFORM: { title: string; items: string[] }[] = [
  {
    title: "Booking and payments",
    items: [
      "Your own booking site with your logo and colors",
      "Card payments straight to your Stripe account",
      "A signed rental agreement and the card saved with every booking",
      "Extras like added weeks, more totes and dollies",
    ],
  },
  {
    title: "Scheduling and customer emails",
    items: [
      "Drop-offs and pickups on one schedule",
      "Confirmations and move-details reminders sent for you",
      "Customers tap \u201cready for pickup\u201d themselves",
    ],
  },
  {
    title: "Tote management, free with every plan",
    items: [
      "A QR label on every tote: what's out, where, and what's due back",
      "Scan out and in with a photo of each tote; damage gets flagged",
      "You decide on a damage charge; the customer gets photos and 48 hours' notice",
      "Customers log what's in each tote and search it at the new place, privately",
    ],
  },
  {
    title: "Reviews",
    items: ["A review request after every pickup", "Reviews shown on your booking site", "Help setting up your Google Business Profile"],
  },
  {
    title: "Customers who find you",
    items: [
      "Featured on your city's page, which sends movers nearby to your booking site",
      "Local moving guides that show your live prices",
      "Realtor closing gifts: tote rentals realtors send their clients, routed to you",
    ],
  },
  {
    title: "Room to grow",
    items: [
      "A branding kit: flyers and tote labels with your booking QR code",
      "Several locations under one brand, each with its own site",
      "The Business Blueprint, a step-by-step playbook",
      "MAX with Marketing: the platform, plus we find your customers", "A tote rack business if you want one",
    ],
  },
];

export default function MaxPage() {
  const groups = (["moving", "hidden", "partner"] as AudienceGroup[]).map((g) => ({
    group: g,
    labels: AUDIENCES.filter((a) => a.group === g).map((a) => a.label),
  }));

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            <a href="#start" className="rounded-xl bg-[#FFC42E] px-4 py-2.5 font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
              Start
            </a>
          </nav>

          <div className="mt-12 grid gap-12 lg:mt-16 lg:grid-cols-[1.05fr_1fr] lg:items-center">
            <div>
              <h1 className="text-[42px] font-extrabold leading-[1.03] tracking-tight sm:text-[62px]">Customers ready to book, sent to you.</h1>
              <p className="mt-5 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                Leads Only is for tote rental businesses keeping their own website and booking. We find people near you who are about to move, talk with them, and hand you the ones ready to book.
              </p>
              <p className="mt-5 text-lg font-bold">
                {MAX_CLIENT_PRICE_LABEL}, <span className="text-[#FFC42E]">{MAX_CLIENT_INTRO_LABEL}</span>. Cancel anytime.
              </p>
              <a
                href="#start"
                className="mt-6 inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40"
              >
                Start Leads Only
              </a>
            </div>
            <SampleHandoff />
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="how">
          <h2 id="how" className={h2}>
            How it works
          </h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0E1A2B] text-xl font-extrabold text-[#FFC42E]">{i + 1}</span>
                <h3 className="mt-4 text-2xl font-extrabold">{s.title}</h3>
                <p className="mt-2 text-lg leading-relaxed text-[#3F5068]">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-[#D5DCE6]" aria-labelledby="page">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-16">
            <div>
              <h2 id="page" className={`${h2} max-w-xl`}>
                Your leads, on your phone
              </h2>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#3F5068]">
                Every customer we hand you lands in your email and on a private leads page. No app to install and no login: bookmark the link.
              </p>
              <ul className="mt-6 max-w-xl space-y-4 text-lg leading-relaxed text-[#3F5068]">
                <li>
                  <strong className="text-[#0E1A2B]">Tap to call or email.</strong> Their phone, email or handle, and how they asked to be reached.
                </li>
                <li>
                  <strong className="text-[#0E1A2B]">Everything we learned.</strong> Move date, where they&apos;re going, home size, how many totes, and what&apos;s on their mind.
                </li>
                <li>
                  <strong className="text-[#0E1A2B]">Where each one came from.</strong> A realtor&apos;s referral, a comment on a listing post, a neighborhood Facebook group, Nextdoor, Reddit, a
                  leasing office. You see what&apos;s working in your area.
                </li>
                <li>
                  <strong className="text-[#0E1A2B]">Mark what happened.</strong> Reached out, booked or not a fit. It tells us where to look harder.
                </li>
              </ul>
            </div>
            <LeadsPagePreview />
          </div>
        </section>

        <section className="bg-white" aria-labelledby="who">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="who" className={`${h2} max-w-3xl`}>
              Who we look for near you
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#3F5068]">
              {AUDIENCES.length} kinds of people who need totes, or can send you the people who do. We follow the seasons: college move-out in May, military moves in summer.
            </p>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {groups.map((g) => (
                <div key={g.group}>
                  <h3 className="text-xl font-extrabold">{GROUP_LABEL[g.group]}</h3>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {g.labels.map((l) => (
                      <li key={l} className="rounded-lg bg-[#EEF1F5] px-3 py-1.5 text-base font-semibold text-[#2A3B52]">
                        {l}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="scroll-mt-4 bg-[#0E1A2B] text-white" aria-labelledby="start-h">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <h2 id="start-h" className={h2}>
                Start Leads Only
              </h2>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#C3CEDD] line-through">${MAX_CLIENT_MONTHLY_CENTS / 100}</span>
                <span className="text-6xl font-extrabold text-[#FFC42E]">${((MAX_CLIENT_MONTHLY_CENTS * (100 - MAX_CLIENT_INTRO.percentOff)) / 10000).toFixed(2)}</span>
                <span className="text-xl font-semibold text-[#C3CEDD]">/month</span>
              </p>
              <p className="mt-1 text-lg font-semibold text-[#C3CEDD]">
                Your first {MAX_CLIENT_INTRO.months} months, then {MAX_CLIENT_PRICE_LABEL}
              </p>
              <ul className="mt-6 space-y-3 text-lg text-[#E4E9F0]">
                {[
                  "Your area goes into our search as soon as you've paid",
                  "Every ready customer emailed to you, with their details",
                  "A private leads page to track who you've called and booked",
                  "Your website, your prices, your customers",
                  "No contract. Cancel from your leads page",
                ].map((x) => (
                  <li key={x} className="flex gap-3">
                    <span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-[#FFC42E]" aria-hidden />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <MaxSignup />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24" aria-labelledby="faq">
          <h2 id="faq" className={h2}>
            Questions
          </h2>
          <dl className="mt-8 max-w-3xl divide-y divide-[#D5DCE6] border-y border-[#D5DCE6]">
            {FAQ.map(([q, a]) => (
              <div key={q} className="py-5">
                <dt className="text-xl font-extrabold">{q}</dt>
                <dd className="mt-2 text-lg leading-relaxed text-[#3F5068]">{a}</dd>
              </div>
            ))}
            <div className="py-5">
              <dt className="text-xl font-extrabold">Want the whole business run in one place?</dt>
              <dd className="mt-2 text-lg leading-relaxed text-[#3F5068]">
                That&apos;s the Storage Network platform for tote rental businesses. One system, from the first booking to the next referral:
                <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                  {PLATFORM.map((g) => (
                    <div key={g.title}>
                      <p className="font-extrabold text-[#0E1A2B]">{g.title}</p>
                      <ul className="mt-2 space-y-1.5 text-base">
                        {g.items.map((x) => (
                          <li key={x} className="flex gap-2.5">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFC42E] ring-1 ring-[#0E1A2B]/20" aria-hidden />
                            {x}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <p className="mt-6">
                  $0 a month and a small cut of each booking, or a flat monthly plan. No contract, no setup fee.{" "}
                  <Link href="/rentals" className="font-bold text-[#0E1A2B] underline underline-offset-4">
                    See the platform
                  </Link>{" "}
                  or{" "}
                  <Link href="/rentals/fit" className="font-bold text-[#0E1A2B] underline underline-offset-4">
                    compare it with how you run things now
                  </Link>
                  .
                </p>
              </dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}

/** What a hand-off looks like (sample, clearly marked). */
function SampleHandoff() {
  const rows: [string, string][] = [
    ["Moving", "April 12, 3-bedroom house"],
    ["Totes", "About 40, for 2 weeks"],
    ["Reach them", "Call, after 5 p.m."],
    ["What matters", "Drop-off before Saturday; stairs at the new place"],
  ];
  return (
    <figure className="mx-auto w-full max-w-md rounded-2xl bg-white p-6 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] sm:p-7 lg:-rotate-1">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-[#FFC42E] px-3 py-1 text-sm font-extrabold">Ready to book</span>
        <span className="text-sm font-semibold text-[#56657B]">Sample</span>
      </div>
      <p className="mt-4 text-3xl font-extrabold">Jordan R.</p>
      <p className="text-base text-[#56657B]">(402) 555-0148</p>
      <dl className="mt-4 divide-y divide-[#E3E8EF] border-y border-[#E3E8EF]">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-3 py-2.5">
            <dt className="text-base font-semibold text-[#56657B]">{k}</dt>
            <dd className="text-base font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-base leading-relaxed text-[#3F5068]">
        Asked in a neighborhood group where to get moving boxes. Liked that totes are delivered and picked up. Comparing two companies, wants to book this week.
      </p>
      <figcaption className="sr-only">A sample of the details you get with each customer we hand off</figcaption>
    </figure>
  );
}
