// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — engine registry (client-safe)
//
// Each engine reads its own preset parameters and knows where its designer
// lives. A catalog item's `preset` is in the engine's own words:
//
//   tote-rack  — the compact design string the designer already uses in its
//                links and in Stripe metadata ("H4x4wt", "M4x4t", …)
//   structure  — { start: <preset id> } from lib/structures/presets, the
//                same ?start= the shed and coop pages link with
//   scene      — the Custom Builder (preview, not in the catalog yet)
//
// The protected parts (guide steps, exact cuts, PDFs) are not here and never
// will be: they stay in each engine's server code, behind a purchase.
// Facts that need the engine's geometry are worked out on the server, in
// lib/server/catalog-facts.ts.
// ═══════════════════════════════════════════════════════════════════════════

import type { EngineId } from "@/lib/catalog/types";
import { decodeTotePlanDesign, isMiniDesign, totePlanDesignHref, type TotePlanDesign } from "@/lib/tote-plans";
import { PRESETS, type PresetId } from "@/lib/structures/presets";

export interface StructurePreset {
  start: PresetId;
}

export interface EngineInfo {
  id: EngineId;
  name: string;
  /** Opens a designer (false: fixed plans) */
  configurable: boolean;
  /** Is `preset` something this engine can open? */
  validPreset(preset: unknown): boolean;
  /** The designer, pre-loaded with `preset`; null when it can't be opened */
  designerHref(preset: unknown): string | null;
}

/** A tote-rack preset (the compact design string), or null. */
export function totePreset(preset: unknown): TotePlanDesign | null {
  return typeof preset === "string" ? decodeTotePlanDesign(preset) : null;
}

/** A structure preset, or null. */
export function structurePreset(preset: unknown): StructurePreset | null {
  if (!preset || typeof preset !== "object") return null;
  const start = (preset as Record<string, unknown>).start;
  return typeof start === "string" && Object.hasOwn(PRESETS, start) ? { start: start as PresetId } : null;
}

export const ENGINES: Record<EngineId, EngineInfo> = {
  "tote-rack": {
    id: "tote-rack",
    name: "Tote rack designer",
    configurable: true,
    validPreset: (p) => totePreset(p) !== null,
    designerHref: (p) => {
      const design = totePreset(p);
      return design ? totePlanDesignHref(design, "catalog") : null;
    },
  },
  structure: {
    id: "structure",
    name: "Shed & coop designer",
    configurable: true,
    validPreset: (p) => structurePreset(p) !== null,
    designerHref: (p) => {
      const preset = structurePreset(p);
      return preset ? `/plans/structures?start=${preset.start}` : null;
    },
  },
  scene: {
    id: "scene",
    name: "Custom storage builder",
    configurable: true,
    // No catalog item uses it yet: nothing to validate against.
    validPreset: () => false,
    designerHref: () => "/plans/builder",
  },
  fixed: {
    id: "fixed",
    name: "Fixed plan",
    configurable: false,
    validPreset: () => false,
    designerHref: () => null,
  },
};

/** Mini tote-rack presets belong to the Mini offer, every other tote preset to All-Access. */
export function isMiniPreset(preset: unknown): boolean {
  const design = totePreset(preset);
  return !!design && isMiniDesign(design);
}
