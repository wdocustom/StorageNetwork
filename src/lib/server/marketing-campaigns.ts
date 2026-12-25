import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// Rules every marketing campaign to plan buyers shares.
//
// Campaigns ship switched off. To start one, add its key to the Worker
// variable MARKETING_CAMPAIGNS_ON (comma-separated); remove it to stop.
// Keys start with "upsell_", so one lookup finds every marketing email a
// person has had (plan_buyer_campaigns also holds service emails, which
// don't count toward the weekly limit).
// ═══════════════════════════════════════════════════════════════════════════

export const MARKETING_PREFIX = "upsell_";
/** At most one marketing email per person in this many days */
export const MARKETING_GAP_DAYS = 7;

export function campaignOn(key: string): boolean {
  return (process.env.MARKETING_CAMPAIGNS_ON ?? "").split(",").some((k) => k.trim() === key);
}

/** The first name marketing emails are signed with. Kept out of the repo. */
export function marketingSenderName(): string | null {
  return process.env.MARKETING_SENDER_NAME?.trim() || null;
}
