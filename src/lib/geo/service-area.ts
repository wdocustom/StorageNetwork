import zipcodes from "@/lib/zipcodes";
import { sameCountryRadius } from "./territory-tiers";

/** How far a new installer goes until they change it */
export const DEFAULT_SERVICE_MILES = 25;
export const MAX_SERVICE_MILES = 85;

export function clampServiceMiles(miles: number): number {
  return Math.max(1, Math.min(MAX_SERVICE_MILES, Math.round(miles) || DEFAULT_SERVICE_MILES));
}

/** Every ZIP within `miles` of home, in the same country, nearest first. */
export function areaZips(homeZip: string, miles: number): string[] {
  const near = sameCountryRadius(homeZip, clampServiceMiles(miles))
    .filter((z) => z !== homeZip)
    .map((zip) => ({ zip, d: zipcodes.distance(homeZip, zip) ?? Infinity }))
    .sort((a, b) => a.d - b.d || a.zip.localeCompare(b.zip));
  return [homeZip, ...near.map((n) => n.zip)];
}

/**
 * Whether the ZIPs that can book match the distance the installer picked.
 * Areas made before the distance set them can be smaller or bigger.
 */
export function areaMatches(homeZip: string, miles: number, zips: string[], extras: string[]): boolean {
  const have = new Set(zips);
  const area = new Set(areaZips(homeZip, miles));
  const added = new Set(extras);
  return [...area].every((z) => have.has(z)) && zips.every((z) => area.has(z) || added.has(z));
}
