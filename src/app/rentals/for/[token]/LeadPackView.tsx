import { ArrowDown, Check } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { leadPackCount, packPackages, shortPackName, suggestPackSlug, type LeadPackPost } from "@/lib/lead-pack";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS, formatCents } from "@/lib/tote-business";
import { lookFor } from "@/lib/site-look";
import { recommendPlan } from "@/lib/pack-details";
import { ownDomain } from "@/lib/pack-intro";
import { PLATFORM } from "@/lib/platform-features";
import { handCounts, type FitStage } from "@/lib/rentals-fit";
import type { PackWithDetails } from "@/lib/server/lead-packs";
import SiteMock from "@/components/sites/SiteMock";
import MaxLoop from "@/components/rentals/MaxLoop";
import MaxValue, { bookingsToCover } from "@/components/rentals/MaxValue";
import OneBooking from "@/components/rentals/OneBooking";
import OwnDomain from "@/components/rentals/OwnDomain";
import SeasonCalendar from "@/components/rentals/SeasonCalendar";
import PackLeads from "./PackLeads";
import PackPlans, { packKnown, type PackPlan } from "./PackPlans";
import PackSticky from "./PackSticky";

// ═══════════════════════════════════════════════════════════════════════════
// The lead pack page's layout (./page.tsx loads the pack). It gives first,
// then sells the platform, MAX with Marketing above all:
//   1. Their leads and a sketch of their booking site
//   2. The leads, ready to work: what to say, and who's been reached
//   3. MAX with Marketing: we do the reaching out, and what it's worth
//   4. One booking by hand and with us
//   5. Their own domain, the dashboard, everything included
//   6. The plans (#plans): the only place to choose, every button leads there
//   7. What happens next, and quick answers
// ═══════════════════════════════════════════════════════════════════════════

const h2 = "text-[34px] font-extrabold leading-[1.06] tracking-tight sm:text-[48px]";
const lede = "mt-4 max-w-2xl text-xl leading-relaxed";
const wrap = "mx-auto max-w-5xl px-4";
const yellow = "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const usd = (c: number) => formatCents(c).replace(/\.00$/, "");

const SCREENS = [
  { src: "home", title: "Your day, on one screen" },
  { src: "bookings", title: "Bookings come in ready" },
  { src: "max", title: "People ready to book, from MAX" },
  { src: "totes", title: "Every tote has a label" },
];

export default function LeadPackView({ pack, token, introOpen, now = new Date() }: { pack: PackWithDetails; token: string; introOpen: boolean; now?: Date }) {
  const name = shortPackName(pack);
  const total = leadPackCount(pack);
  const partners = pack.groups.reduce((n, g) => n + g.leads.length, 0);
  const posts = [...pack.posts].sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
  const go = (plan: PackPlan) => `/rentals/for/${token}/go?to=${plan === "outside" ? "outside" : `join&plan=${plan}`}`;
  const rec = recommendPlan(pack.details, pack.business.website, pack.plan);
  const domain = ownDomain(pack.business.website);
  const slug = pack.business.slug ?? suggestPackSlug(pack.business.name);
  const { look, color } = lookFor({ slug: pack.business.slug ?? "", plan: "own_brand", brand_color: pack.business.color ?? pack.look?.color ?? "#0E1A2B", city: pack.business.area?.split(",")[0] ?? null, look: pack.look });
  const pkgs = packPackages(pack);
  // The package in the middle of their own prices, or of our sample
  const price = [...pkgs].sort((a, b) => a.price_cents - b.price_cents)[Math.floor((pkgs.length - 1) / 2)].price_cents;
  const cover = bookingsToCover(price);
  const booking = pack.details?.booking;
  const stage: FitStage = pack.business.website && (booking === "online" || booking === "form" || !booking) ? "2" : "1";
  const hand = handCounts(stage);
  const first = usd(Math.round(MAX_MARKETING_MONTHLY_CENTS * (1 - MAX_FIRST_MONTH_PERCENT_OFF / 100)));
  const faq: [string, string][] = [
    ["How many customers will MAX bring me?", "It depends on your area and the time of year, so we don't promise a number. You see everyone we hand you on your dashboard, and you can cancel any month it isn't worth it."],
    ["Who does the talking?", "We do, from Storage Network's own account. We never post as you and never text anyone."],
    ["What about the website I have?", `Keep it, or let your booking site take its place. ${domain ? `Your booking site can be at www.${domain}, or at book.${domain} next to the site you have.` : "If you own a domain name, your booking site can use it."} That comes with MAX with Marketing and Your own brand.`],
    ["Who gets the money?", "You do. Payments go to your own Stripe account and we take no cut. Stripe's card fee applies."],
    ["Is there a contract?", "No. It's month to month, there's no setup fee, and you can cancel from your dashboard."],
  ];

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* ── 1. Their leads, and their site ── */}
      <header className="overflow-hidden bg-[#0E1A2B] text-white">
        <div className={`${wrap} pb-16 pt-5 sm:pb-20`}>
          <nav className="flex items-center justify-between gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto sm:h-11" />
            <a href="#plans" className="inline-flex min-h-11 items-center text-lg font-semibold text-[#C3CEDD] underline-offset-4 hover:text-white hover:underline">
              Plans
            </a>
          </nav>
          <div className="mt-9 grid gap-12 lg:mt-14 lg:grid-cols-[1.3fr_1fr] lg:items-center">
            <div>
              <h1 className="text-balance text-[40px] font-extrabold leading-[1.04] tracking-tight [overflow-wrap:anywhere] sm:text-[58px]">
                {total} local leads for {name}, and a booking site to match.
              </h1>
              <p className={`${lede} text-[#C3CEDD]`}>
                {pack.business.area} businesses whose clients need totes, picked for you. The list is yours to keep, free. Then see how we can do the reaching out for you.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href="#leads" className={yellow}>
                  Open my leads <ArrowDown className="h-5 w-5" aria-hidden />
                </a>
                <a href="#max" className="inline-flex min-h-14 items-center justify-center rounded-xl px-7 text-xl font-bold text-white ring-2 ring-white/25 hover:bg-white/10 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40">
                  Have us do it
                </a>
              </div>
              <p className="mt-5 text-base text-[#C3CEDD]">Every contact is public. Nothing was posted or sent in your name.</p>
            </div>
            <figure className="mx-auto">
              <SiteMock
                look={look}
                brand={color}
                name={name}
                logoUrl={pack.details?.logoUrl ?? null}
                address={domain ? `www.${domain}` : `${slug}.storage-network.app`}
                packages={pkgs.slice(0, 2).map((p) => ({ name: p.name, what: `${p.totes} totes${p.period ? `, ${p.period}` : ""}`, price: usd(p.price_cents) }))}
                className="w-[290px]"
              />
              <figcaption className="mt-4 max-w-[290px] text-center text-base leading-snug text-[#C3CEDD]">Our sketch of your booking site{domain ? ", on your own domain" : ""}</figcaption>
            </figure>
          </div>
        </div>
      </header>

      <main>
        {/* ── 2. The leads ── */}
        <section id="leads" className={`${wrap} scroll-mt-4 py-14 sm:py-20`} aria-labelledby="leads-h">
          <h2 id="leads-h" className={h2}>
            Your leads, ready to work.
          </h2>
          <p className={`${lede} text-[#3F5068]`}>Each kind of partner comes with a message you can send. Check them off as you go.</p>
          {(pack.highlights.length > 0 || pack.catches.length > 0) && (
            <div className={`mt-8 grid items-start gap-4 ${pack.highlights.length > 0 && pack.catches.length > 0 ? "md:grid-cols-[1.4fr_1fr]" : ""}`}>
              {pack.highlights.length > 0 && (
                <div>
                  <h3 className="text-xl font-extrabold">Why these fit {name}</h3>
                  <ul className="mt-3 space-y-2.5">
                    {pack.highlights.map((h) => (
                      <li key={h} className="flex gap-3 text-lg leading-snug text-[#3F5068]">
                        <Check className="mt-1 h-5 w-5 shrink-0 text-[#0E1A2B]" strokeWidth={3} aria-hidden />
                        {h}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {pack.catches.length > 0 && (
                <div className="rounded-2xl bg-[#FFC42E] p-5">
                  <h3 className="text-xl font-extrabold">{pack.catches.length === 1 ? "One thing we caught" : "A few things we caught"}</h3>
                  <ul className="mt-2 space-y-2">
                    {pack.catches.map((c) => (
                      <li key={c} className="text-lg leading-snug">
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {posts.length > 0 && (
            <div className="mt-10">
              <h3 className="text-2xl font-extrabold">People talking about their move</h3>
              <p className="mt-1 text-lg text-[#56657B]">{pack.window ? `Public posts, ${pack.window}` : "Public posts"}</p>
              <ul className="mt-4 space-y-3">
                {posts.map((p) => (
                  <PostRow key={p.url} post={p} />
                ))}
              </ul>
            </div>
          )}
          {pack.groups.length > 0 && (
            <div className="mt-10">
              <PackLeads groups={pack.groups} business={{ name, area: pack.business.area, site: domain }} token={token} />
            </div>
          )}
        </section>

        {/* ── 3. MAX with Marketing ── */}
        <section id="max" className="scroll-mt-0 bg-[#0E1A2B] text-white" aria-labelledby="max-h">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="max-h" className={`${h2} max-w-3xl`}>
              Rather not make {total} calls? We&apos;ll make the connections.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>
              This list is one search. With MAX with Marketing we look every day, talk with the people we find, and sell the tote rental for {name}. Your booking site takes it from there.
            </p>
            <div className="mt-10">
              <MaxLoop business={name} outsideHref={null} />
            </div>

            <h3 className="mt-16 max-w-3xl text-[28px] font-extrabold leading-tight tracking-tight sm:text-[38px]">There&apos;s someone moving every month. We know who to look for.</h3>
            <p className="mt-3 text-lg text-[#C3CEDD]">Yellow is each group&apos;s busy season.</p>
            <div className="mt-6">
              <SeasonCalendar month={now.getUTCMonth() + 1} />
            </div>

            <div className="mt-16 grid gap-10 lg:grid-cols-[1.35fr_1fr] lg:items-center lg:gap-14">
              <div>
                <h3 className="mb-6 text-[28px] font-extrabold leading-tight tracking-tight sm:text-[38px]">The most for your money.</h3>
                <MaxValue />
              </div>
              <div className="rounded-3xl bg-[#FFC42E] p-6 text-[#0E1A2B] sm:p-8">
                <p className="text-[80px] font-extrabold leading-none tabular-nums">{cover}</p>
                <p className="mt-2 text-2xl font-extrabold leading-tight">{cover === 1 ? "booking covers" : "bookings cover"} a month of MAX with Marketing.</p>
                <p className="mt-3 text-lg leading-snug">
                  At {usd(price)} a booking{pack.packages.length ? ", from your own prices" : ""}, before card fees and your own costs. Your first month is half off, at {first}.
                </p>
                <a href="#plans" className="mt-6 flex min-h-14 items-center justify-center rounded-xl bg-[#0E1A2B] px-5 text-xl font-extrabold text-white hover:bg-[#1B2D48]">
                  See what&apos;s in it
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
            <OneBooking stage={stage} />
          </div>
          <p className="mt-4 text-lg text-[#3F5068]">&ldquo;Today&rdquo; is our picture of a rental run by hand. Count your own and see how close it is.</p>
        </section>

        {/* ── 5. Their domain, the dashboard, everything ── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="domain">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="domain" className={`${h2} max-w-3xl [overflow-wrap:anywhere]`}>
              {domain ? `Keep ${domain}. We'll put your booking site on it.` : "Have your own domain name? Bring it."}
            </h2>
            <p className={`${lede} text-[#3F5068]`}>Customers see your name in the address bar. It comes with MAX with Marketing and Your own brand, at no extra cost.</p>
            <div className="mt-10">
              <OwnDomain domain={domain} ours={slug} />
            </div>
          </div>
        </section>

        <section className="bg-[#0E1A2B] text-white" aria-labelledby="dash">
          <div className={`${wrap} py-16 sm:py-24`}>
            <h2 id="dash" className={h2}>
              Run it all from your phone.
            </h2>
            <p className={`${lede} text-[#C3CEDD]`}>Real screens from the dashboard you get. Your {partners} partners go straight into your Sales list.</p>
            <ul className="-mx-4 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {SCREENS.map((s) => (
                <li key={s.src} className="w-[70%] shrink-0 snap-start sm:w-[40%] lg:w-auto">
                  <div className="rounded-[30px] bg-[#1B2A40] p-2 ring-1 ring-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element -- small static screenshots */}
                    <img src={`/rentals-scale/${s.src}.webp`} alt="" width={640} height={940} loading="lazy" className="block h-auto w-full rounded-[23px]" />
                  </div>
                  <p className="mt-4 text-xl font-extrabold leading-tight">{s.title}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${wrap} py-16 sm:py-24`} aria-labelledby="all">
          <h2 id="all" className={h2}>
            Everything it does for you.
          </h2>
          <div className="mt-8 grid items-start gap-3 md:grid-cols-2">
            {PLATFORM.map((g) => (
              <details key={g.title} className="group rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 text-xl font-extrabold leading-snug focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] [&::-webkit-details-marker]:hidden">
                  {g.title}
                  <span className="text-2xl font-normal text-[#56657B] transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <ul className="space-y-2.5 px-5 pb-5 text-lg leading-snug text-[#3F5068]">
                  {g.items.map((x) => (
                    <li key={x} className="flex gap-3">
                      <Check className="mt-1 h-5 w-5 shrink-0 text-[#0E1A2B]" strokeWidth={3} aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>

        {/* ── 6. The plans: the one place to pick, every other button comes here ── */}
        <PackPlans name={name} partners={partners} introOpen={introOpen} go={go} known={packKnown(pack)} agreed={!!pack.plan} rec={rec} cover={{ bookings: cover, price }} />

        {/* ── 7. What happens next ── */}
        <section className={`${wrap} pb-16 pt-14 sm:pb-24 sm:pt-20`} aria-labelledby="next">
          <h2 id="next" className={h2}>
            What happens next
          </h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              ["You sign up", `It takes a few minutes. Your ${packKnown(pack)} and all ${partners} partners come with you.`],
              ["Look it over", "Preview your booking site and change anything you like. We'll do it with you on a 15-minute call if you want."],
              ["Go live", "Your plan starts when you do. With MAX with Marketing, we start looking for your customers."],
            ].map(([t, b], i) => (
              <li key={t}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0E1A2B] text-lg font-extrabold text-[#FFC42E]" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-3 text-2xl font-extrabold">{t}</h3>
                <p className="mt-1.5 text-lg leading-snug text-[#3F5068]">{b}</p>
              </li>
            ))}
          </ol>
          <h2 className="mt-16 text-[30px] font-extrabold leading-tight">Quick answers</h2>
          <div className="mt-5 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
            {faq.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="text-2xl font-normal text-[#56657B] transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="max-w-3xl pb-5 text-lg leading-relaxed text-[#3F5068]">{a}</p>
              </details>
            ))}
          </div>
          <a href="#plans" className="mt-10 flex min-h-14 items-center justify-center rounded-xl bg-[#0E1A2B] px-7 text-xl font-extrabold text-white hover:bg-[#1B2D48] sm:inline-flex">
            Back to the plans
          </a>
        </section>
      </main>

      <footer className="border-t border-[#DCE3EC] px-4 pb-24 pt-8 text-center text-sm text-[#56657B] sm:pb-8">A one-time sample from Storage Network. Contacts are from public business pages and posts.</footer>
      <PackSticky label={rec.plan === "max" ? `Get MAX, ${first} your first month` : "See your plan"} />
    </div>
  );
}

function PostRow({ post: p }: { post: LeadPackPost }) {
  return (
    <li className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
        {p.source && <span className="rounded-md bg-[#0E1A2B] px-2 py-0.5 text-white">{p.source}</span>}
        {p.posted && <span className="text-[#56657B]">{p.posted}</span>}
        <span className={`rounded-md px-2 py-0.5 ${p.confirmed ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#F2F4F7] text-[#56657B]"}`}>{p.confirmed ? "Moving locally" : "Worth a look"}</span>
      </div>
      <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block text-xl font-extrabold leading-snug hover:underline hover:underline-offset-4">
        {p.title}
      </a>
      {p.note && <p className="mt-1.5 text-base leading-snug text-[#3F5068]">{p.note}</p>}
    </li>
  );
}
