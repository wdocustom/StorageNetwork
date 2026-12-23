// ═══════════════════════════════════════════════════════════════════════════
// The last tote rack a visitor designed, kept in this browser (client only)
//
// Only a design they changed themselves is saved. When they come back to the
// designer without one in the link, the welcome-back sheet offers it again.
// ═══════════════════════════════════════════════════════════════════════════

import { encodeTotePlanDesign, decodeTotePlanDesign, type TotePlanDesign } from "@/lib/tote-plans";

const KEY = "sn_plan_design";
const SHOWN_KEY = "sn_plan_welcome";
const DAY = 24 * 3600_000;
/** After this long, a rack from an old visit isn't what they're here for */
export const SAVED_DESIGN_DAYS = 60;

export function saveDesign(design: TotePlanDesign, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ design: encodeTotePlanDesign(design), at: now }));
    // Designing in this visit: a reload brings the design back by its link, not the sheet
    sessionStorage.setItem(SHOWN_KEY, "1");
  } catch {
    /* storage blocked */
  }
}

/** Their rack from an earlier visit, once per visit; null when there's nothing to welcome them back to. */
export function takeSavedDesign(now = Date.now()): TotePlanDesign | null {
  try {
    if (sessionStorage.getItem(SHOWN_KEY)) return null;
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { design?: unknown; at?: unknown };
    if (typeof saved.design !== "string" || typeof saved.at !== "number" || now - saved.at > SAVED_DESIGN_DAYS * DAY) return null;
    const design = decodeTotePlanDesign(saved.design);
    if (design) sessionStorage.setItem(SHOWN_KEY, "1");
    return design;
  } catch {
    return null;
  }
}
