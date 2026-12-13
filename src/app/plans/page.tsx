import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import { PlanGrid } from "@/components/plans/catalog/PlanGrid";
import { ZipCostsProvider } from "@/components/plans/catalog/ZipCosts";
import { categoryPath, getItem, hubLayout, itemsInCategory, PLANS_HUB_PATH, publishedItems, visibleCategories, type CatalogItem, type HubRowCandidate } from "@/lib/catalog";
import { catalogListJsonLd } from "@/lib/schema/catalog";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import { PRO_PATH } from "@/lib/schema/structures";

// ═══════════════════════════════════════════════════════════════════════════
// THE PLANS HUB — /plans
//
// Every DIY plan, by category. While the catalog is small it's one grid,
// most built first: curated rows ("Most built", one per category…) would
// show the same few cards again and again, so hubLayout() keeps them
// collapsed until there are enough plans for each row to show mostly new
// ones (lib/catalog HUB_ROW_RULES).
//
// Ad links to /plans with a design or tracking params still go straight to
// the tote rack designer (next.config.mjs), as they did before the hub.
// ═══════════════════════════════════════════════════════════════════════════

const TITLE = "DIY Build Plans: Tote Racks, Sheds, Chicken Coops & More | Storage Network";
const DESCRIPTION =
  "DIY plans for tote racks, sheds, chicken coops and outdoor builds. Design most of them free in 3D to fit your space, see the material cost, then get the cut list, step-by-step guide and PDF.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ["DIY build plans", "tote rack plans", "shed plans", "chicken coop plans", "woodworking plans", "DIY garage storage plans"],
  alternates: { canonical: PLANS_HUB_PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: PLANS_HUB_PATH, type: "website", siteName: "Storage Network", locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const STEPS = [
  { title: "Pick a plan", text: "Start from a tote rack, shed, coop or one of the finished plans above." },
  { title: "Make it fit, free", text: "Most plans open in a 3D designer: change the size and options and see what the materials cost as you go." },
  { title: "Get the plans and build", text: "Pay once for the cut list, the shopping list, every step in 3D and a printable PDF." },
];

const byPopularity = (a: CatalogItem, b: CatalogItem) => (b.popularity ?? 0) - (a.popularity ?? 0);

export default function PlansHubPage() {
  const items = publishedItems().sort(byPopularity);
  const categories = visibleCategories();
  const candidates: HubRowCandidate[] = [
    { id: "most-built", title: "Most built", slugs: items.slice(0, 8).map((i) => i.slug) },
    ...categories.map((c) => ({ id: c.slug, title: c.name, slugs: itemsInCategory(c.slug).map((i) => i.slug) })),
  ];
  const layout = hubLayout(
    items.map((i) => i.slug),
    candidates,
  );
  const jsonLd = [catalogListJsonLd("DIY Build Plans", PLANS_HUB_PATH, DESCRIPTION, items), generateBreadcrumbJsonLd([{ name: "DIY Plans", path: PLANS_HUB_PATH }])];

  return (
    <div className={`${legible.className} ${ui.page}`}>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <PlansHeader />
      <main className={ui.wrap}>
        <section className="pb-8 pt-4 sm:pt-8">
          <p className="text-base font-bold uppercase tracking-wide text-[#FFC42E]">DIY build plans</p>
          <h1 className={`${ui.h1} mt-2 max-w-[20ch]`}>Build it yourself, sized to fit your space</h1>
          <p className={`mt-4 max-w-[52ch] text-xl ${ui.muted}`}>
            Tote racks, sheds, chicken coops and more. Design most plans free in 3D, see what the materials cost, and pay only for the plans you build.
          </p>
          <nav aria-label="Plan categories" className="mt-6">
            {/* One scrolling row on phones, wrapped on wider screens */}
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {categories.map((c) => (
                <li key={c.slug} className="flex-none">
                  <Link
                    href={categoryPath(c)}
                    className="flex min-h-12 items-center gap-2 rounded-full border border-[#2A3D5E] bg-[#13233A] px-5 font-semibold text-white hover:border-[#FFC42E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]"
                  >
                    {c.name}
                    <span className={`text-base ${ui.faint}`}>{itemsInCategory(c.slug).length}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </section>

        <ZipCostsProvider>
          {layout.kind === "grid" ? (
            <section aria-labelledby="all-plans">
              <h2 id="all-plans" className="sr-only">
                All plans
              </h2>
              <PlanGrid items={layout.slugs.map((s) => getItem(s)!)} firstPriority />
            </section>
          ) : (
            layout.rows.map((row, i) => (
              <section key={row.id} aria-labelledby={`row-${row.id}`} className="mt-12 first:mt-0">
                <h2 id={`row-${row.id}`} className={`${ui.h2} mb-5`}>
                  {row.title}
                </h2>
                <PlanGrid items={row.slugs.map((s) => getItem(s)!)} zip={i === 0} firstPriority={i === 0} />
              </section>
            ))
          )}
        </ZipCostsProvider>

        <section aria-labelledby="how" className="mt-16">
          <h2 id="how" className={ui.h2}>
            How it works
          </h2>
          <ol className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t-4 border-[#FFC42E]/70 pt-3">
                <span aria-hidden className="text-base font-bold text-[#FFC42E]">
                  Step {i + 1}
                </span>
                <b className="mt-0.5 block text-xl font-extrabold">{s.title}</b>
                <p className={`mt-1 ${ui.muted}`}>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="built" className="mt-16 grid gap-5 md:grid-cols-2">
          <div className={`p-6 ${ui.panel}`}>
            <h2 id="built" className="text-2xl font-extrabold">
              Rather have it built?
            </h2>
            <p className={`mt-2 ${ui.muted}`}>
              Storage Network installers build tote racks, sheds and coops in many areas. Open a design and press <b className="text-white">Have it built</b> or{" "}
              <b className="text-white">Get it built</b> to find one near you and send them exactly what you want.
            </p>
          </div>
          <div className={`p-6 ${ui.panel}`}>
            <h2 className="text-2xl font-extrabold">Already bought plans?</h2>
            <p className={`mt-2 ${ui.muted}`}>Every plan you&apos;ve bought is in one place, with a link we can email you again.</p>
            <Link href="/plans/library" className={`${ui.secondary} mt-4`}>
              Open my plans
            </Link>
          </div>
        </section>

        <p className={`mt-10 text-lg ${ui.muted}`}>
          Install sheds and coops for a living?{" "}
          <Link href={PRO_PATH} className="inline-flex items-center gap-1 font-semibold text-[#FFC42E] underline underline-offset-4">
            The designer for installers
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </p>
      </main>
      <PlansFooter />
    </div>
  );
}
