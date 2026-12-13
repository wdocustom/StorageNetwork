import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { Breadcrumbs, PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import { PlanGrid } from "@/components/plans/catalog/PlanGrid";
import { ZipCostsProvider } from "@/components/plans/catalog/ZipCosts";
import { CATEGORIES_WITH_OWN_PAGES, categoryPath, getCategory, itemsInCategory, PLANS_HUB_PATH, visibleCategories } from "@/lib/catalog";
import { catalogListJsonLd } from "@/lib/schema/catalog";

// ═══════════════════════════════════════════════════════════════════════════
// /plans/<category> — every plan in a category (Garage & Storage, Outdoor,
// Workbenches & Shop…). Tote racks and sheds & coops have pages of their
// own (src/app/plans/tote-racks, sheds-and-coops). A category with no
// published plans has no page.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamicParams = false;

type Params = { params: Promise<{ category: string }> };

export function generateStaticParams() {
  return visibleCategories()
    .filter((c) => !CATEGORIES_WITH_OWN_PAGES.includes(c.slug))
    .map((c) => ({ category: c.slug }));
}

function categoryAt(slug: string) {
  const category = getCategory(slug);
  return category && !CATEGORIES_WITH_OWN_PAGES.includes(slug) && itemsInCategory(slug).length ? category : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const category = categoryAt((await params).category);
  if (!category) return {};
  const path = categoryPath(category);
  return {
    title: category.seo.title,
    description: category.seo.description,
    alternates: { canonical: path },
    openGraph: { title: category.seo.title, description: category.seo.description, url: path, type: "website", siteName: "Storage Network", locale: "en_US" },
    twitter: { card: "summary_large_image", title: category.seo.title, description: category.seo.description },
  };
}

export default async function CategoryPage({ params }: Params) {
  const category = categoryAt((await params).category);
  if (!category) notFound();
  const items = itemsInCategory(category.slug);
  const path = categoryPath(category);

  return (
    <div className={`${legible.className} ${ui.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogListJsonLd(category.name, path, category.seo.description, items)) }} />
      <PlansHeader />
      <main className={ui.wrap}>
        <Breadcrumbs
          trail={[
            { name: "DIY Plans", path: PLANS_HUB_PATH },
            { name: category.name, path },
          ]}
        />
        <section className="pb-8 pt-4">
          <h1 className={ui.h1}>{category.name} plans</h1>
          <p className={`mt-3 max-w-[52ch] text-xl ${ui.muted}`}>{category.blurb}.</p>
        </section>
        <ZipCostsProvider>
          <section aria-label={`${category.name} plans`}>
            <PlanGrid items={items} showCategory={false} firstPriority />
          </section>
        </ZipCostsProvider>
      </main>
      <PlansFooter />
    </div>
  );
}
