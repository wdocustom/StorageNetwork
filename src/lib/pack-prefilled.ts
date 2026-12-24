// What we filled in for a business that signed up from its lead pack, and what
// it still has to add (see src/lib/pack-details.ts). Kept apart from the rest
// so the dashboard doesn't load the ZIP code list.

import type { SettingsId } from "@/lib/rental-settings";

export const blank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && v !== null && !Object.keys(v).length);

/** Where each filled-in setting is, for the owner's "check these" card and ours */
export const FILLED_FIELDS: Record<string, { label: string; tab: "settings" | "pricing"; anchor?: SettingsId }> = {
  contact_phone: { label: "Phone", tab: "settings", anchor: "profile" },
  contact_email: { label: "Contact email", tab: "settings", anchor: "profile" },
  website_url: { label: "Website link", tab: "settings", anchor: "profile" },
  tagline: { label: "Tagline", tab: "settings", anchor: "profile" },
  logo_url: { label: "Logo", tab: "settings", anchor: "design" },
  brand_color: { label: "Brand color", tab: "settings", anchor: "design" },
  min_notice_days: { label: "Booking notice", tab: "settings", anchor: "stock" },
  home_zip: { label: "Delivery area", tab: "settings", anchor: "service-area" },
  closed_weekdays: { label: "Days off", tab: "settings", anchor: "schedule" },
  time_windows: { label: "Time windows", tab: "pricing" },
  instagram_url: { label: "Instagram", tab: "settings", anchor: "storefront" },
  facebook_url: { label: "Facebook", tab: "settings", anchor: "storefront" },
  google_url: { label: "Google profile", tab: "settings", anchor: "storefront" },
  faqs: { label: "Questions and answers", tab: "settings", anchor: "storefront" },
  legal_name: { label: "Legal name", tab: "settings", anchor: "agreement" },
  agreement_terms: { label: "Late and damage fees", tab: "settings", anchor: "agreement" },
  packages: { label: "Packages and prices", tab: "pricing" },
  extras: { label: "Extras", tab: "pricing" },
};

export interface Prefilled {
  fields: string[];
  /** Their prices weren't on their site: the packages are our examples */
  samplePrices: boolean;
  /** The owner said it looks right */
  seen: boolean;
  /** An outside MAX sign-up's pack, tied to them once they pay */
  packToken?: string;
}

export function readPrefilled(raw: unknown): Prefilled | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return { fields: (Array.isArray(r.fields) ? r.fields : []).filter((x): x is string => typeof x === "string" && x in FILLED_FIELDS), samplePrices: r.samplePrices === true, seen: r.seen === true };
}

/** What a business still has to add, in the order it matters */
export function detailGaps(b: Record<string, unknown>, samplePrices: boolean): string[] {
  const own = b.plan === "own_brand" && !b.network_id;
  return [
    ...(samplePrices ? ["packages"] : []),
    ...(own ? ["logo_url"] : []),
    ...["contact_phone", "home_zip", "legal_name"],
  ].filter((k) => k === "packages" || blank(b[k]));
}
