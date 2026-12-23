"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Material cost for a DIY plan design — the plan's own shopping list at
// retail prices (src/lib/plan-retail-prices.ts) — and the tools it calls
// for. Shown live in the plans designer so buyers see what the build costs
// and what it takes before they buy the plan.
// ═══════════════════════════════════════════════════════════════════════════

import { generateDIYPlan, type CompleteDIYPlan } from "@/app/actions/generate-plan";
import { parseTotePlanDesign } from "@/lib/tote-plans";
import { priceShoppingList, type MaterialEstimate } from "@/lib/plan-retail-prices";

/** What the build needs: the priced materials, plus the plan's tools list. */
export type BuildNeeds = MaterialEstimate & {
  /** Tool names from the plan's own checklist, power tools first */
  tools: string[];
  /** How many of `tools` (the first ones) are power tools */
  powerTools: number;
  /** The first lines of this rack's own cut list; the rest come with the plans */
  cutPreview: CutPreview;
};

export interface CutPreview {
  lines: { name: string; qty: number; length: string; material: string }[];
  /** Lines in the full cut list that aren't shown */
  more: number;
}

/** Cut-list lines a visitor sees before buying */
const PREVIEW_LINES = 3;

function previewCuts(plan: CompleteDIYPlan): CutPreview {
  const total = plan.moduleTypes.reduce((n, t) => n + t.parts.length, 0);
  const lines = (plan.moduleTypes[0]?.parts ?? []).slice(0, PREVIEW_LINES).map(({ name, qty, length, material }) => ({ name, qty, length, material }));
  return { lines, more: total - lines.length };
}

/** Power tools lead the list: they're what tells a buyer what they're in for. */
const POWER_TOOLS = ["Table Saw", "Miter Saw", "Circular Saw", "Drill/Driver"];

export async function estimatePlanMaterials(rawDesign: unknown): Promise<BuildNeeds | null> {
  const design = parseTotePlanDesign(rawDesign);
  if (!design) return null;
  const plan = await generateDIYPlan(design);
  // Only the tool names and the first cut-list lines leave the server; the
  // plan itself (every other cut, the boards, the steps) stays behind the paywall.
  const power = POWER_TOOLS.filter((t) => plan.allTools.includes(t));
  const tools = [...power, ...plan.allTools.filter((t) => !power.includes(t))];
  return { ...priceShoppingList(plan.shoppingList, design), tools, powerTools: power.length, cutPreview: previewCuts(plan) };
}
