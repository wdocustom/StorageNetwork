import { getPlanReviews, type PlanReviewsData } from "@/app/actions/plan-reviews";
import { summarizeRatings } from "@/lib/reviews";
import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Star } from "lucide-react";
import PlansDesignerSection from "@/components/plans/PlansDesigner";
import { PUBLIC_PLANS } from "@/lib/plans-config";
import { BAY_OPENING_IN, MODULE_MAX_COLS, MODULE_MAX_ROWS, TOTE_PLAN_LIMITS, UNIT_DEPTH_IN } from "@/lib/tote-plans";
import { MINI } from "@/lib/mini-rack";
import { LADDER_JIG_NAME } from "@/lib/ladder-jig";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import { planPageHref } from "@/lib/plan-pages";
import {
  PLANS_FAQS,
  PLANS_PRICES,
  ladderJigProductJsonLd,
  miniPlansProductJsonLd,
  PLANS_UPDATED,
  plansFaqJsonLd,
  plansWebPageJsonLd,
  publicPlanProductsJsonLd,
  totePlansProductJsonLd,
} from "@/lib/schema/plans";
import { ResendLinkPanel } from "@/components/plans/PlansStorefront";
import GiftSection from "@/components/plans/GiftSection";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS — /plans: design a tote rack and buy its plans, on one page
//
// The landing page for plan ads (≈90% phones, mostly Facebook) IS the
// designer (it used to be a storefront in front of /plans/checkout, which
// now forwards here with its query). Built for older DIY homeowners: one
// sans serif made for legibility (Atkinson Hyperlegible Next), body text at
// 18–20px, 48px+ tap targets, navy with tote-lid yellow for actions only.
//
// Every choice and price appears once: the designer's three steps (Your
// totes → Size and options → Get the plans) are also "how it works"; the
// buy card holds what's included and the samples. Below it: real reviews
// and plain facts, the questions the page doesn't already answer, gifts
// (closed until asked for), and "already bought?". Server-rendered for SEO;
// every FAQ stays in the structured data and on the page.
// ═══════════════════════════════════════════════════════════════════════════

// No size-adjusted fallback: Next.js has no metrics for this face yet (it warns at build).
const legible = Atkinson_Hyperlegible_Next({ subsets: ["latin"], weight: ["400", "600", "700", "800"], display: "swap", adjustFontFallback: false });

const TITLE = "DIY Tote Rack Plans for 27-Gallon & 6.5 Qt Mini Totes | Storage Network";
const DESCRIPTION = `Design a tote rack that fits your wall, free in 3D, then get the plans: full-size 2×4 racks for 27-gallon totes (${PLANS_PRICES.allAccess}) or Mini racks for HDX 6.5 qt totes (${PLANS_PRICES.mini}). Cut list, shopping list and every step in 3D, plus a printable PDF. Pay once: every size of your rack, for life.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/plans",
  },
  keywords: [
    "tote rack plans",
    "27 gallon tote rack plans",
    "DIY tote rack plans",
    "tote storage rack plans",
    "HDX tote rack plans",
    "Greenmade tote rack plans",
    "2x4 tote rack plans",
    "rolling tote rack plans",
    "tote organizer plans",
    "tote rack cut list",
    "garage storage shelf plans",
    "mini tote rack plans",
    "6.5 qt tote rack plans",
    "shoebox tote storage rack",
    "tote rack designer",
  ],
  openGraph: {
    title: "Design a Tote Rack That Fits Your Wall",
    description: DESCRIPTION,
    url: "/plans",
    type: "website",
    siteName: "Storage Network",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Design a Tote Rack That Fits Your Wall",
    description: DESCRIPTION,
  },
};

// Reviews are re-read at most hourly (ISR).
export const revalidate = 3600;

const EMPTY_REVIEWS: PlanReviewsData = { summary: summarizeRatings([]), reviews: [] };

// ── Proof ────────────────────────────────────────────────────────────────────
// Floors, rounded down so they stay true; raise them as the numbers grow.
// Paid jobs completed by Storage Network installers with the same build
// system (73 on Nov 12, 2026: leads paid/completed).
const PRO_INSTALLS = "70+";
// People who bought tote plans themselves (43 on Dec 1, 2026).
const PLAN_BUYERS = "40+";

// ── At a glance ──────────────────────────────────────────────────────────────
// A plain spec table: the format answer engines quote most readily. Shown
// under "More questions".
const AT_A_GLANCE: [string, string][] = [
  ["Full-size", `27-gallon totes, 2×4s, ${BAY_OPENING_IN}" bays, ${UNIT_DEPTH_IN}" deep. Casters, worktop or sideways. ${PLANS_PRICES.allAccess}.`],
  ["Mini", `HDX 6.5 qt totes, 2×3s and plywood, ${MINI.opening}" bays, ${MINI.depth}" deep. Top or sideways. ${PLANS_PRICES.mini}.`],
  ["Size", `Full-size up to ${TOTE_PLAN_LIMITS.maxCols} wide by ${TOTE_PLAN_LIMITS.maxRows} high, ${TOTE_PLAN_LIMITS.maxUnits} racks (built as ${MODULE_MAX_COLS}×${MODULE_MAX_ROWS} modules). Mini up to ${TOTE_PLAN_LIMITS.maxRowsMini} high.`],
  ["Includes", "Cut list, shopping list, every step in 3D, printable PDF."],
];

// Only what the page above doesn't already answer is shown open. The
// rest (still in the FAQ structured data) sits under "More questions".
const TOP_FAQ_QUESTIONS = [
  "What totes do these tote rack plans fit?",
  "How do I get my plans after I buy?",
];

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function PlansPage() {
  const [reviews, toteReviews, miniReviews] = await Promise.all([
    getPlanReviews({ limit: 24 }).catch(() => EMPTY_REVIEWS),
    getPlanReviews({ product: "tote", limit: 5 }).catch(() => EMPTY_REVIEWS),
    getPlanReviews({ product: "mini", limit: 5 }).catch(() => EMPTY_REVIEWS),
  ]);
  const jsonLd = [
    plansWebPageJsonLd(DESCRIPTION),
    generateBreadcrumbJsonLd([{ name: "DIY Build Plans", path: "/plans" }]),
    totePlansProductJsonLd(toteReviews),
    miniPlansProductJsonLd(miniReviews),
    ladderJigProductJsonLd(),
    ...publicPlanProductsJsonLd(),
    plansFaqJsonLd(),
  ];

  const otherPlans = [
    { href: "/plans/jig", title: `${LADDER_JIG_NAME} Plans` },
    ...PUBLIC_PLANS.map((plan) => ({ href: planPageHref(plan.id) ?? "/plans", title: `${plan.name} Plans` })),
  ];
  const topFaqs = TOP_FAQ_QUESTIONS.map((q) => PLANS_FAQS.find((f) => f.question === q)).filter(
    (f): f is (typeof PLANS_FAQS)[number] => !!f
  );
  const moreFaqs = PLANS_FAQS.filter((f) => !TOP_FAQ_QUESTIONS.includes(f.question));
  // Photo reviews first, then newest. Up to three, quoted in full.
  const quotes = [...reviews.reviews]
    .filter((r) => r.comment || r.headline)
    .sort((a, b) => Number(b.photos.length > 0) - Number(a.photos.length > 0))
    .slice(0, 3);
  const h2 = "text-[28px] font-extrabold leading-tight sm:text-[32px]";

  return (
    <div className={`${legible.className} min-h-screen bg-[#0E1A2B] text-lg leading-relaxed text-[#F4F6F9] antialiased sm:text-xl`}>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}

      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label="Storage Network home" className="flex min-h-12 items-center">
          <Image src="/landing_page_logo.png" alt="Storage Network" width={96} height={36} className="h-9 w-auto" priority />
        </Link>
        <nav aria-label="Breadcrumb" className="sr-only">
          <ol>
            <li><Link href="/">Home</Link></li>
            <li aria-current="page">DIY Build Plans</li>
          </ol>
        </nav>
        <div className="flex items-center gap-6 text-lg font-semibold text-[#C3CEDD]">
          <a href="#gift" className="flex min-h-12 items-center hover:text-white">Gift</a>
          <a href="#my-plans" className="flex min-h-12 items-center hover:text-white">My plans</a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="pb-5 pt-2 sm:pb-7">
          <h1 className="max-w-3xl text-[34px] font-extrabold leading-[1.1] sm:text-5xl">Design a tote rack that fits your wall.</h1>
          <p className="mt-2 max-w-2xl text-lg text-[#C3CEDD] sm:text-[21px]">
            Free to design, no account needed. Pay only when you want the plans.
          </p>
        </div>

        <PlansDesignerSection />

        {/* ── Trust: real reviews and plain facts ─────────────────────── */}
        <section id="reviews" aria-labelledby="trust" className="mt-16 scroll-mt-6 border-t border-[#2A3D5E] pt-12 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-10">
          <h2 id="trust" className="sr-only">From people who built it</h2>
          <div className="space-y-4">
            {quotes.map((r) => (
              <figure key={r.id} className="m-0 rounded-3xl bg-[#15243A] p-6 sm:p-7">
                <div className="flex gap-1" role="img" aria-label={`${r.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star key={i} className={`h-6 w-6 ${i < r.rating ? "fill-[#FFC42E] text-[#FFC42E]" : "text-[#2A3D5E]"}`} aria-hidden />
                  ))}
                </div>
                <blockquote className="mt-3 text-[21px] font-semibold leading-snug sm:text-2xl">
                  &ldquo;{r.comment ?? r.headline}&rdquo;
                </blockquote>
                <figcaption className="mt-3 text-lg text-[#C3CEDD]">
                  <strong className="text-white">{r.name}</strong>, verified plan buyer{r.meta ? `. ${r.meta}` : ""}
                </figcaption>
              </figure>
            ))}
            {reviews.summary.total >= 3 && (
              <p className="text-lg text-[#C3CEDD]">
                {reviews.summary.average.toFixed(1)} out of 5 from {reviews.summary.total} verified plan buyers.
              </p>
            )}
          </div>
          <ul className="mt-8 space-y-5 lg:mt-0">
            <li className="text-lg leading-snug text-[#C3CEDD]">
              <strong className="block text-2xl text-white">{PLAN_BUYERS} homeowners</strong>have bought these plans
            </li>
            <li className="text-lg leading-snug text-[#C3CEDD]">
              <strong className="block text-2xl text-white">{PRO_INSTALLS} racks</strong>built by our pro installers from the same plans
            </li>
            <li className="text-lg leading-snug text-[#C3CEDD]">
              <strong className="block text-2xl text-white">Veteran-owned</strong>in Omaha, Nebraska
            </li>
          </ul>
        </section>

        {/* ── Questions the page doesn't already answer ─────────────────── */}
        <section aria-labelledby="questions" className="mt-16 max-w-3xl">
          <h2 id="questions" className={h2}>Questions</h2>
          <div className="mt-4 divide-y divide-[#2A3D5E] border-y border-[#2A3D5E]">
            {topFaqs.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold">
                  <h3>{faq.question}</h3>
                  <ChevronDown className="h-6 w-6 shrink-0 text-[#FFC42E] transition group-open:rotate-180" aria-hidden />
                </summary>
                <p className="pb-5 text-lg leading-relaxed text-[#C3CEDD]">{faq.answer}</p>
              </details>
            ))}
            <details className="group">
              <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold text-[#C3CEDD]">
                <span>More questions</span>
                <ChevronDown className="h-6 w-6 shrink-0 text-[#FFC42E] transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="space-y-6 pb-6">
                {moreFaqs.map((faq) => (
                  <div key={faq.question}>
                    <h3 className="text-lg font-bold">{faq.question}</h3>
                    <p className="mt-1 text-lg leading-relaxed text-[#C3CEDD]">{faq.answer}</p>
                  </div>
                ))}
                <table className="w-full text-left text-lg">
                  <caption className="mb-2 text-left text-lg font-bold">Plan specs</caption>
                  <tbody className="divide-y divide-[#2A3D5E]">
                    {AT_A_GLANCE.map(([label, value]) => (
                      <tr key={label}>
                        <th scope="row" className="w-28 py-2 pr-3 align-top font-semibold text-[#C3CEDD]">{label}</th>
                        <td className="py-2">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </section>

        {/* ── Gift: closed until asked for (header link, /plans/gift) ───── */}
        <div className="max-w-3xl [&>section]:border-[#2A3D5E] [&>section]:py-12">
          <GiftSection>
            <h2 className={h2}>Know someone with a garage full of piles?</h2>
            <p className="mt-2 text-lg text-[#C3CEDD]">
              Send the full-size plans to one person or a whole crew. Each gets their own link and lifetime access.
            </p>
          </GiftSection>
        </div>

        {/* ── Footer ───────────────────────────────────────────────── */}
        <footer className="space-y-6 border-t border-[#2A3D5E] pb-36 pt-10 text-lg text-[#C3CEDD]">
          <details id="my-plans" className="group scroll-mt-6">
            <summary className="flex min-h-12 cursor-pointer list-none items-center font-bold text-white">
              Already bought? Get your plan link
            </summary>
            <div className="mt-4 max-w-xl">
              <ResendLinkPanel />
            </div>
          </details>
          <nav aria-label="More plans" className="flex flex-wrap gap-x-6 gap-y-1">
            {otherPlans.map((p) => (
              <Link key={p.href} href={p.href} className="flex min-h-12 items-center underline-offset-4 hover:text-white hover:underline">
                {p.title}
              </Link>
            ))}
            <Link href="/installer-network" className="flex min-h-12 items-center underline-offset-4 hover:text-white hover:underline">Find an installer</Link>
            <Link href="/join?src=plans" className="flex min-h-12 items-center underline-offset-4 hover:text-white hover:underline">Build these for a living</Link>
          </nav>
          <p className="text-base">
            © Storage Network. Updated{" "}
            <time dateTime={PLANS_UPDATED}>
              {new Date(`${PLANS_UPDATED}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
            </time>
          </p>
        </footer>
      </main>
    </div>
  );
}
