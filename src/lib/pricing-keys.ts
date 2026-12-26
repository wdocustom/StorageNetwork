// Every price an installer can set. The Settings form and the server that
// saves it both read this list, so a price that can be typed is a price that
// is kept.

import type { InstallerPricing } from "@/types/viewModels";
import { BESTSELLER_PRESETS } from "@/lib/presets";
import { SHELVING_CONFIGS } from "@/lib/shelving";
import { OVERHEAD_GRID_PRESETS } from "@/lib/overhead-storage";
import { RAISED_BED_SIZES } from "@/lib/raised-beds";

const under = (id: string) => id.replace(/-/g, "_");

export const presetKey = (id: string) => `bestseller_${under(id)}`;
export const shelvingKey = (id: string) => `shelving_${under(id)}`;
export const overheadKey = (id: string) => `overhead_${id}`;
export const raisedBedKey = (id: string) => `raised_bed_${id}`;

export const RACK_KEYS = ["standard_slot", "standard_tote", "standard_tote_clear", "standard_wheels", "plywood_top"];
export const MINI_KEYS = ["mini_slot", "mini_tote", "mini_wheels"];
export const RAISED_BED_ADDON_KEYS = [
  "raised_bed_stain_addon",
  "raised_bed_liner_addon",
  "raised_bed_paint_white_addon",
  "raised_bed_depth_increase_addon",
  "raised_bed_bottom_shelf_addon",
  "raised_bed_post_72_addon",
  "raised_bed_post_84_addon",
  "raised_bed_post_96_addon",
  "raised_bed_hook_addon",
  "raised_bed_high_wind_weighted_addon",
];
export const CHAIR_KEYS = ["adirondack_chair", "adirondack_chair_paint_addon"];

export const PRICE_KEYS = [
  ...RACK_KEYS,
  ...MINI_KEYS,
  ...BESTSELLER_PRESETS.map((p) => presetKey(p.id)),
  ...SHELVING_CONFIGS.map((c) => shelvingKey(c.id)),
  ...OVERHEAD_GRID_PRESETS.map((p) => overheadKey(p.id)),
  ...RAISED_BED_SIZES.map((b) => raisedBedKey(b.id)),
  ...RAISED_BED_ADDON_KEYS,
  ...CHAIR_KEYS,
] as (keyof InstallerPricing)[];

export const PRESET_DISABLED_KEYS = BESTSELLER_PRESETS.map((p) => `${presetKey(p.id)}_disabled`) as (keyof InstallerPricing)[];

/** How many of their own prices an installer has set */
export function ownPriceCount(pricing: InstallerPricing | null | undefined): number {
  return pricing ? PRICE_KEYS.filter((k) => typeof pricing[k] === "number").length : 0;
}
