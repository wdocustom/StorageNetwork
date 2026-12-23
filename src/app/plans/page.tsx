import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import { PlanGrid } from "@/components/plans/catalog/PlanGrid";
import { ZipCostsProvider } from "@/components/plans/catalog/ZipCosts";
import { categoryPath, designerHref, getCategory, getItem, hubLayout, itemPath, itemsInCategory, offerFor, PLANS_HUB_PATH, publishedItems, visibleCategories, type CatalogItem, type HubRowCandidate } from "@/lib/catalog";
import { priceLabel } from "@/lib/catalog/format";
import { searchWords, type SearchEntry } from "@/lib/catalog/search";
import HubSearch from "@/components/plans/catalog/HubSearch";
import TrackLink from "@/components/plans/catalog/TrackLink";
import { HUB_CHOICES, HUB_STARTS } from "@/content/plans/hub";
import { catalogListJsonLd } from "@/lib/schema/catalog";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import { PRO_PATH } from "@/lib/schema/structures";

// ═══════════════════════════════════════════════════════════════════════════
// THE PLANS HUB — /plans
//
// First screen: "What do you want to build?" — one big tile per thing we
// sell, each one tap into where it's designed or bought (content/plans/hub).
// It fits a phone screen: 90% of visitors are on phones, and a choice has
// to be visible without scrolling. Tote racks lead: most of the sales.
//
// Below it, every DIY plan, by category. While the catalog is small it's one grid,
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
  { title: "Pick what you're building", text: "A tote rack, shed or coop, or a finished plan like the Adirondack chair." },
  { title: "Make it fit, free", text: "Most plans open in a 3D designer: change the size and options and see what the materials cost as you go." },
  { title: "Get the plans and build", text: "Pay once for the cut list, the shopping list, every step in 3D and a printable PDF." },
];

function Choices() {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
      {HUB_CHOICES.map((c, i) => {
        const item = getItem(c.slug);
        if (!item?.media.thumb) return null;
        const offer = offerFor(item);
        return (
          <li key={c.slug}>
            <TrackLink
              event="hub_choice"
              detail={c.title}
              href={c.href ?? itemPath(item)}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#2A3D5E] bg-[#13233A] hover:border-[#FFC42E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]"
            >
              <span className="relative block aspect-[16/10] bg-[#EEF1F5] sm:aspect-[3/2]">
                <Image src={item.media.thumb} alt="" fill sizes="(min-width: 1024px) 280px, 50vw" className="object-cover" priority={i < 4} />
              </span>
              <span className="flex flex-1 items-start justify-between gap-1 px-3 py-2">
                <span className="min-w-0">
                  <b className="block text-[17px] font-extrabold leading-tight text-white sm:text-lg">{c.title}</b>
                  <span className={`block text-[15px] leading-snug sm:text-base ${ui.muted}`}>
                    <b className="font-bold text-[#FFC42E]">{priceLabel(offer)}</b> {c.note}
                  </span>
                  <span className={`block text-[15px] leading-snug sm:text-base ${ui.muted}`}>{item.kind === "fixed" ? "Finished plan" : "Design free"}</span>
                </span>
                <ChevronRight aria-hidden className="mt-0.5 h-5 w-5 flex-none text-[#8FA0B8] group-hover:text-[#FFC42E]" />
              </span>
            </TrackLink>
          </li>
        );
      })}
    </ul>
  );
}

/** Every plan, small enough to send to the browser: what the search box matches against */
function searchEntries(items: readonly CatalogItem[]): SearchEntry[] {
  return items.map((i) => {
    const categories = i.categories.map((c) => getCategory(c)?.name ?? "");
    return {
      slug: i.slug,
      title: i.title,
      note: `${getCategory(i.primaryCategory)?.name ?? "Plans"} · ${priceLabel(offerFor(i))}`,
      href: itemPath(i),
      thumb: i.media.thumb,
      titleWords: searchWords(i.title).join(" "),
      words: [...new Set(searchWords([...categories, ...i.tags, ...(i.seo.keywords ?? []), i.summary].join(" ")))].join(" "),
      popularity: i.popularity ?? 0,
    };
  });
}

const byPopularity = (a: CatalogItem, b: CatalogItem) => (b.popularity ?? 0) - (a.popularity ?? 0);

export default function PlansHubPage() {
  const items = publishedItems().sort(byPopularity);
  const categories = visibleCategories();
  // The hub's pills: categories that are some plan's main home. One that only
  // repeats plans from another ("Garage & Storage" is the tote racks again)
  // keeps its page, for search, but isn't a choice here.
  const pills = categories.filter((c) => items.some((i) => i.primaryCategory === c.slug));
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
        <section aria-labelledby="choose" className="pb-10 pt-1 sm:pt-6">
          <h1 id="choose" className="text-[clamp(26px,4.5vw,48px)] font-extrabold leading-[1.1]">
            What do you want to build?
          </h1>
          <p className={`mb-3 mt-1 sm:mb-6 sm:mt-3 sm:text-xl ${ui.muted}`}>Design it in 3D before you pay. See the size, the options and what the materials cost.</p>
          <HubSearch entries={searchEntries(items)} />
          <Choices />
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <h2 className={`mr-1 w-full text-base sm:w-auto ${ui.muted}`}>Popular starting points</h2>
            {HUB_STARTS.map(({ slug, label }) => {
              const item = getItem(slug)!;
              return (
                <TrackLink
                  key={slug}
                  event="hub_choice"
                  detail={`start:${label}`}
                  href={designerHref(item) ?? itemPath(item)}
                  className="flex min-h-12 items-center rounded-full border border-[#2A3D5E] bg-[#13233A] px-4 text-base font-semibold text-white hover:border-[#FFC42E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]"
                >
                  {label}
                  {item.offer === "mini-all-access" && ` · ${priceLabel(offerFor(item))}`}
                </TrackLink>
              );
            })}
          </div>
          <p className={`mt-4 text-base ${ui.muted}`}>
            Already bought plans?{" "}
            <Link href="/plans/library" className="font-semibold text-[#FFC42E] underline underline-offset-4">
              Open my plans
            </Link>
          </p>
        </section>

        <section aria-labelledby="browse" className="border-t border-[#2A3D5E] pt-10">
          <h2 id="browse" className={ui.h2}>
            Every plan
          </h2>
          <nav aria-label="Plan categories" className="mb-6 mt-4">
            {/* One scrolling row on phones, wrapped on wider screens */}
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {pills.map((c) => (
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
              <PlanGrid items={layout.slugs.map((s) => getItem(s)!)} track="hub_card" />
            </section>
          ) : (
            layout.rows.map((row, i) => (
              <section key={row.id} aria-labelledby={`row-${row.id}`} className="mt-12 first:mt-0">
                <h2 id={`row-${row.id}`} className={`${ui.h2} mb-5`}>
                  {row.title}
                </h2>
                <PlanGrid items={row.slugs.map((s) => getItem(s)!)} zip={i === 0} track="hub_card" />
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
              Don&apos;t want to build it yourself?
            </h2>
            <p className={`mt-2 ${ui.muted}`}>Design your tote rack, shed or coop, then ask a Storage Network installer near you for a price.</p>
            <TrackLink event="built_for_me_hub" href="#choose" className={`${ui.secondary} mt-4`}>
              Design it, then ask for a price
            </TrackLink>
            <p className={`mt-3 text-base ${ui.faint}`}>Availability depends on your area.</p>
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
