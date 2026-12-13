import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — facts a card shows, worked out by each engine
//
// Footprint and typical material cost come from the same engine and the
// same price list the designer uses, at its preset; nothing is typed in by
// hand, so a card can't drift from the designer it opens. National-average
// prices (the designer's defaults), not a ZIP: cacheable, and the same for
// every visitor and for search engines. Only totals leave the server,
// never the cut list or the shopping list.
//
// Skill and build time aren't something an engine can work out: they come
// from the catalog entry when it has them.
// ═══════════════════════════════════════════════════════════════════════════

import { generateDIYPlan } from "@/app/actions/generate-plan";
import { structurePreset, totePreset } from "@/lib/catalog/engines";
import type { CatalogItem, PlanFacts } from "@/lib/catalog/types";
import { priceShoppingList } from "@/lib/plan-retail-prices";
import { designOuterSize } from "@/lib/tote-plans";
import { frameStructure } from "@/lib/structures/framing";
import { installedEnvelope } from "@/lib/structures/haul";
import { baselineBook, priceTakeoff } from "@/lib/structures/pricing/pricing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { resolveRunConflicts } from "@/lib/structures/designer/edits";

async function engineFacts(item: CatalogItem): Promise<PlanFacts> {
  if (item.kind !== "configurable") return {};
  if (item.engine === "tote-rack") {
    const design = totePreset(item.preset);
    if (!design) return {};
    const plan = await generateDIYPlan(design);
    const size = designOuterSize(design);
    return {
      footprintIn: { w: Math.round(size.widthIn), d: Math.round(size.depthIn), h: Math.round(size.heightIn) },
      // Totes left out: many buyers already own them (the designer shows them apart too)
      materialsUsd: Math.round(priceShoppingList(plan.shoppingList, design).materialsTotal),
    };
  }
  if (item.engine === "structure") {
    const preset = structurePreset(item.preset);
    if (!preset) return {};
    // As the designer opens it (?start=): run conflicts settled the same way
    const spec = resolveRunConflicts(PRESETS[preset.start]).spec;
    const framing = frameStructure(spec);
    const slabs = buildSurfaces(spec, framing);
    const priced = priceTakeoff(takeoff(spec, framing, slabs).lines, baselineBook());
    return {
      footprintIn: { w: spec.width, d: spec.depth, h: Math.round(installedEnvelope(framing, slabs).height) },
      materialsUsd: Math.round(priced.total),
    };
  }
  return {};
}

/** The item's facts: the engine's, then anything the entry states itself (skill, hours, a fixed plan's size). */
export async function catalogFacts(item: CatalogItem): Promise<PlanFacts> {
  return { ...(await engineFacts(item)), ...item.facts };
}
