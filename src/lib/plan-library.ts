// ═══════════════════════════════════════════════════════════════════════════
// MY BUILDS — client-safe pieces of the plan library
// ═══════════════════════════════════════════════════════════════════════════

import { TOTE_PLAN_MINI, TOTE_RACKS_PATH } from "@/lib/tote-plans";

export const CONTACT_EMAIL = "contact@storage-network.app";

/** The buyer's library, reachable from any of their access tokens. */
export function libraryHref(token: string): string {
  return `/plans/library?token=${encodeURIComponent(token)}`;
}

/** The Mini designer for a 27-gallon buyer: their plan link earns the owner price (checked server-side). */
export function miniOwnerOffer(token: string): { href: string; price: number } {
  return { href: `${TOTE_RACKS_PATH}?design=M4x4t&member=${encodeURIComponent(token)}`, price: TOTE_PLAN_MINI.ownerPrice };
}
