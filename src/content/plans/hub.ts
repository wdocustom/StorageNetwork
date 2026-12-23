// ═══════════════════════════════════════════════════════════════════════════
// The /plans hub's first screen: "What do you want to build?"
//
// One big tile per thing we sell, each one tap into where it's designed or
// bought. Four, so they fit a phone screen (2 × 2) with the heading: 90% of
// visitors are on phones, and the choice has to show without scrolling.
// Tote racks lead: they're most of the sales.
//
//   slug   the plan whose picture and price the tile shows
//   href   where a tap goes: the designer for what's designed (the shed
//          designer opens its chooser on that kind, ?kind=), or nothing for
//          a finished plan, which opens its plan page
// ═══════════════════════════════════════════════════════════════════════════

import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

export interface HubChoice {
  slug: string;
  title: string;
  /** After the price: what it buys, in a few words */
  note: string;
  href?: string;
}

export const HUB_CHOICES: HubChoice[] = [
  { slug: "27-gallon-tote-rack", title: "Tote racks", note: "every size, for life", href: TOTE_RACKS_PATH },
  { slug: "10x12-storage-shed", title: "Sheds", note: "per design", href: "/plans/structures?kind=shed" },
  { slug: "4x8-raised-chicken-coop", title: "Chicken coops", note: "per design", href: "/plans/structures?kind=coop" },
  { slug: "adirondack-chair", title: "Adirondack chair", note: "with 3D guide" },
];

/** Under the tiles: designs people start from most, each opening the designer on it */
export const HUB_STARTS: { slug: string; label: string }[] = [
  { slug: "27-gallon-tote-rack", label: "27-gallon tote rack" },
  { slug: "mini-tote-rack", label: "Mini tote rack" },
  { slug: "rolling-tote-rack", label: "Rolling rack with worktop" },
];
