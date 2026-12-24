// The rental dashboard's settings pages. Each has its own address
// (/rentals/dashboard?tab=settings#payments), which emails link to: don't
// rename one without keeping the old name working.

export const SETTINGS_IDS = [
  "schedule",
  "service-area",
  "delivery-fees",
  "stock",
  "profile",
  "design",
  "storefront",
  "domain",
  "city-pages",
  "google",
  "payments",
  "agreement",
  "billing",
  "notifications",
  "network",
] as const;
export type SettingsId = (typeof SETTINGS_IDS)[number];

/** The settings page an address points at, or null for the menu */
export function readSection({ search, hash }: { search: string; hash: string }): SettingsId | null {
  // Back from connecting a domain on the owner's domain company's site
  if (new URLSearchParams(search).get("connected") === "domain") return "domain";
  const id = hash.replace(/^#/, "");
  return SETTINGS_IDS.find((x) => x === id) ?? null;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Every day", "Closed Sun", "Mon to Fri", "Open 3 days" */
export function daysLine(closed: number[] | null | undefined): string {
  const off = [...new Set(closed ?? [])].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (!off.length) return "Every day";
  if (off.length === 7) return "Closed every day";
  if (off.join() === "0,6") return "Mon to Fri";
  return off.length <= 2 ? `Closed ${off.map((d) => DAYS[d]).join(", ")}` : `Open ${7 - off.length} ${off.length === 6 ? "day" : "days"}`;
}

/** "100 totes", or the notice they need while totes aren't counted. Short enough for a phone. */
export function stockLine(totes: number | null | undefined, noticeDays: number): string {
  if (totes) return `${totes.toLocaleString("en-US")} ${totes === 1 ? "tote" : "totes"}`;
  return noticeDays <= 0 ? "Same day" : noticeDays === 1 ? "1 day's notice" : `${noticeDays} days' notice`;
}

/** What delivery costs: "Free within 25 miles", or free everywhere they go */
export const deliveryLine = (fees: { over_miles: number }[] | null | undefined): string => (fees?.length ? `Free within ${fees[0].over_miles} miles` : "Always free");
