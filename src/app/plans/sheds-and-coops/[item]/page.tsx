import type { Metadata } from "next";
import PlanItemPage, { configurableItemAt, planItemMetadata } from "@/components/plans/catalog/PlanItemPage";
import { itemsUnder } from "@/lib/catalog";

// /plans/sheds-and-coops/<item> — a plan's page (components/plans/catalog/PlanItemPage).
// Pages with a folder of their own here (e.g. sheds, ladder-jig) win over this one.

export const dynamicParams = false;

const CATEGORY = "sheds-and-coops";

type Params = { params: Promise<{ item: string }> };

export function generateStaticParams() {
  return itemsUnder(CATEGORY)
    .filter((i) => i.kind === "configurable")
    .map((i) => ({ item: i.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = configurableItemAt(CATEGORY, (await params).item);
  return found ? planItemMetadata(found) : {};
}

export default async function Page({ params }: Params) {
  return <PlanItemPage item={configurableItemAt(CATEGORY, (await params).item)} />;
}
