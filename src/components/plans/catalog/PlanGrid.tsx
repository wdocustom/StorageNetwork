import PlanCard from "@/components/plans/catalog/PlanCard";
import { LOCAL_COSTS_ON, ZipCostsControl } from "@/components/plans/catalog/ZipCosts";
import type { PlanEvent } from "@/lib/plan-events";
import type { CatalogItem } from "@/lib/catalog";
import type { PlanFacts } from "@/lib/catalog/types";
import { catalogFactsFor } from "@/lib/server/catalog-facts";

// A grid of plan cards with the ZIP box above it when any card's material
// cost can be priced near a ZIP (sheds and coops). Needs a ZipCostsProvider
// around it.

export async function PlanGrid({ items, showCategory = true, zip = true, firstPriority = false, track }: { items: readonly CatalogItem[]; showCategory?: boolean; zip?: boolean; firstPriority?: boolean; track?: PlanEvent }) {
  const facts: Record<string, PlanFacts> = await catalogFactsFor(items);
  const local = LOCAL_COSTS_ON && zip && items.some((i) => i.engine === "structure");
  return (
    <>
      {local && (
        <div className="mb-5">
          <ZipCostsControl />
        </div>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, i) => (
          <PlanCard key={item.slug} item={item} facts={facts[item.slug]} showCategory={showCategory} priority={firstPriority && i < 3} track={track} />
        ))}
      </ul>
    </>
  );
}
