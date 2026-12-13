import type { Metadata } from "next";
import FixedPlanPage, { fixedPlanAt, fixedPlanMetadata } from "@/components/plans/catalog/FixedPlanPage";
import PlanItemPage, { configurableItemAt, planItemMetadata } from "@/components/plans/catalog/PlanItemPage";
import { CATEGORIES_WITH_OWN_PAGES, publishedItems } from "@/lib/catalog";
import { getPlanPage } from "@/lib/plan-pages";

// ═══════════════════════════════════════════════════════════════════════════
// /plans/<category>/<item> — a plan's page, for categories without a folder
// of their own (tote racks and sheds & coops have one: their [item] pages
// render the same component). A fixed plan with page content (the chair)
// gets its sales page; a configurable one, the plan page that opens the
// designer. Anything else 404s.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamicParams = false;

type Params = { params: Promise<{ category: string; item: string }> };

export function generateStaticParams() {
  return publishedItems()
    .filter((i) => !CATEGORIES_WITH_OWN_PAGES.includes(i.primaryCategory))
    .filter((i) => i.kind === "configurable" || getPlanPage(i.slug))
    .map((i) => ({ category: i.primaryCategory, item: i.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { category, item } = await params;
  const fixed = fixedPlanAt(category, item);
  if (fixed) return fixedPlanMetadata(fixed);
  const configurable = configurableItemAt(category, item);
  return configurable ? planItemMetadata(configurable) : {};
}

export default async function Page({ params }: Params) {
  const { category, item } = await params;
  const fixed = fixedPlanAt(category, item);
  if (fixed) return <FixedPlanPage found={fixed} />;
  return <PlanItemPage item={configurableItemAt(category, item)} />;
}
