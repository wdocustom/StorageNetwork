// Same-country ZIP radius. Pure, so it can be unit-tested.

import zipcodes from "@/lib/zipcodes";
import { countryOfPostal } from "./postal";

/**
 * Postal keys within `miles` of `key`, restricted to the same country.
 * zipcodes.radius() mixes datasets, so e.g. a Detroit ZIP returns Windsor,
 * ON FSAs. Territories never cross the border: the installer's Stripe
 * account, currency and tax regime are all single-country.
 */
export function sameCountryRadius(key: string, miles: number): string[] {
  const country = countryOfPostal(key);
  return (zipcodes.radius(key, miles) ?? []).filter((z) => countryOfPostal(z) === country);
}
