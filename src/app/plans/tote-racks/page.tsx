import { getPlanReviews, type PlanReviewsData } from "@/app/actions/plan-reviews";
import { summarizeRatings } from "@/lib/reviews";
import type { Metadata } from "next";
import { legible } from "@/app/fonts/legible";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import PlansDesignerSection, { type DesignerProof } from "@/components/plans/PlansDesigner";
import PlansOffer from "@/components/plans/PlansOffer";
import { planProofCounts } from "@/lib/server/plan-proof";
import { unstable_cache } from "next/cache";
import { BAY_OPENING_IN, MODULE_MAX_COLS, MODULE_MAX_ROWS, TOTE_PLAN_LIMITS, TOTE_RACKS_PATH, UNIT_DEPTH_IN } from "@/lib/tote-plans";
import { MINI } from "@/lib/mini-rack";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import { itemPath, itemsUnder, PLANS_HUB_PATH, publishedItems } from "@/lib/catalog";
import { STRUCTURES_PATH } from "@/lib/schema/structures";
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
// TOTE RACK PLANS — /plans/tote-racks: design a tote rack and buy its plans,
// on one page (this was /plans until the plans hub; /plans with a design, an
// offer or an ad click still forwards here: next.config.mjs)
//
// The landing page for plan ads (≈90% phones, mostly Facebook) IS the
// designer (it used to be a storefront in front of /plans/checkout, which
// now forwards here with its query). Built for older DIY homeowners: one
// sans serif made for legibility (Atkinson Hyperlegible Next), body text at
// 18–20px, 48px+ tap targets, navy with tote-lid yellow for actions only.
//
// The designer shows one step at a time (Totes → Size → Options → Plans)
// under a delivery-tracker progress bar, with the 3D rack, its live size
// and the plans + materials cost always in view. A real review and the
// buyer counts sit beside the price, where people decide. Below: the
// questions the page doesn't already answer, gifts (closed until asked
// for), and "already bought?". Server-rendered for SEO; every FAQ stays in
// the structured data and on the page.
// ═══════════════════════════════════════════════════════════════════════════

// No size-adjusted fallback: Next.js has no metrics for this face yet (it warns at build).

const TITLE = "DIY Tote Rack Plans for 27-Gallon & 6.5 Qt Mini Totes | Storage Network";
const DESCRIPTION = `Design a tote rack that fits your wall, free in 3D, then get the plans: full-size 2×4 racks for 27-gallon totes (${PLANS_PRICES.allAccess}) or Mini racks for HDX 6.5 qt totes (${PLANS_PRICES.mini}). Cut list, shopping list and every step in 3D, plus a printable PDF. Pay once: every size of your rack, for life.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: TOTE_RACKS_PATH,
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
    url: TOTE_RACKS_PATH,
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

// The page's own reads, cached the same hour. Supabase's fetches are
// uncached, so reading them directly would render the page on every visit
// (2.5–3s before the first byte, inside Facebook's browser); cached, every
// ad click gets the stored page. Reviews also refresh when one is published
// or hidden (revalidateTag "plan-reviews").
const cachedReviews = unstable_cache(
  (product: "tote" | "mini" | "all", limit: number) => getPlanReviews(product === "all" ? { limit } : { product, limit }),
  ["plans-page-reviews"],
  { revalidate: 3600, tags: ["plan-reviews"] },
);
const cachedProofCounts = unstable_cache(planProofCounts, ["plans-page-proof"], { revalidate: 3600 });

const EMPTY_REVIEWS: PlanReviewsData = { summary: summarizeRatings([]), reviews: [] };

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

/** "A long review… that goes on" → at most `max` characters, cut at a word. */
/** Keep whole sentences that fit; cut mid-sentence only when even the first is too long.
 *  (Cutting at a word left "…Seems stupid to buy…" beside the price.) */
function shorten(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  let out = "";
  for (const s of t.split(/(?<=[.!?])\s+/)) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > max) break;
    out = next;
  }
  if (out) return out;
  return `${t.slice(0, t.lastIndexOf(" ", max - 1)).replace(/[,;:.\s]+$/, "")}…`;
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function PlansPage() {
  const [reviews, toteReviews, miniReviews] = await Promise.all([
    cachedReviews("all", 24).catch(() => EMPTY_REVIEWS),
    cachedReviews("tote", 5).catch(() => EMPTY_REVIEWS),
    cachedReviews("mini", 5).catch(() => EMPTY_REVIEWS),
  ]);
  const jsonLd = [
    plansWebPageJsonLd(DESCRIPTION),
    generateBreadcrumbJsonLd([
      { name: "DIY Plans", path: PLANS_HUB_PATH },
      { name: "Tote Rack Plans", path: TOTE_RACKS_PATH },
    ]),
    totePlansProductJsonLd(toteReviews),
    miniPlansProductJsonLd(miniReviews),
    ladderJigProductJsonLd(),
    ...publicPlanProductsJsonLd(),
    plansFaqJsonLd(),
  ];

  // Every other plan in the catalog, by its page: the tote rack layouts, the jig, the chair…
  const otherPlans = [
    { href: PLANS_HUB_PATH, title: "All DIY plans" },
    ...itemsUnder("tote-racks").map((item) => ({ href: itemPath(item), title: `${item.title} Plans` })),
    ...publishedItems()
      .filter((item) => item.primaryCategory !== "tote-racks")
      .filter((item) => item.kind === "fixed")
      .map((item) => ({ href: itemPath(item), title: `${item.title} Plans` })),
    { href: STRUCTURES_PATH, title: "Shed & Chicken Coop Plans" },
  ];
  const topFaqs = TOP_FAQ_QUESTIONS.map((q) => PLANS_FAQS.find((f) => f.question === q)).filter(
    (f): f is (typeof PLANS_FAQS)[number] => !!f
  );
  const moreFaqs = PLANS_FAQS.filter((f) => !TOP_FAQ_QUESTIONS.includes(f.question));
  // One real review beside the price, where people decide: the best-rated,
  // newest written one, kept short.
  const best = [...reviews.reviews].filter((r) => r.comment || r.headline).sort((a, b) => b.rating - a.rating)[0];
  const proof: DesignerProof = {
    quote: best
      ? { text: shorten(best.comment ?? best.headline ?? "", 160), name: best.name, meta: best.meta, rating: best.rating }
      : null,
    ...(await cachedProofCounts()),
  };
  const h2 = "text-[28px] font-extrabold leading-tight sm:text-[32px]";

  return (
    <div className={`${legible.className} min-h-screen bg-[#0E1A2B] text-lg leading-relaxed text-[#F4F6F9] antialiased sm:text-xl`}>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}

      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-1 sm:px-6 sm:py-4">
        <Link href="/" aria-label="Storage Network home" className="flex min-h-12 items-center">
          <Image src="/landing_page_logo.png" alt="Storage Network" width={96} height={36} className="h-9 w-auto" priority />
        </Link>
        <nav aria-label="Breadcrumb" className="sr-only">
          <ol>
            <li><Link href="/">Home</Link></li>
            <li><Link href={PLANS_HUB_PATH}>DIY Plans</Link></li>
            <li aria-current="page">Tote Rack Plans</li>
          </ol>
        </nav>
        <div className="flex items-center gap-6 text-lg font-semibold text-[#C3CEDD]">
          <a href="#gift" className="flex min-h-12 items-center hover:text-white">Gift</a>
          <Link href="/plans/library" className="flex min-h-12 items-center hover:text-white">My plans</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="pb-3 sm:pb-6">
          <PlansOffer price={PLANS_PRICES.allAccess} miniPrice={PLANS_PRICES.mini} proof={proof} />
        </div>

        <PlansDesignerSection proof={proof} />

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
