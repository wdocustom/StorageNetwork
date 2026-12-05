// ═══════════════════════════════════════════════════════════════════════════
// Network markets: the places Storage Network covers, from installers'
// service ZIPs. Installers within MERGE_MILES of each other are one market;
// markets are ordered by when the first installer there joined (Omaha first,
// where it started). Named after a nearby major city when one is close,
// else the ZIP's own city.
// ═══════════════════════════════════════════════════════════════════════════

export interface MarketPoint {
  lat: number;
  lng: number;
  /** The ZIP's city and state */
  city: string;
  state: string;
  joinedAt: string;
}

export interface Market {
  name: string;
  state: string;
  lat: number;
  lng: number;
  joinedAt: string;
}

export interface NamedPlace {
  name: string;
  state: string;
  lat: number;
  lng: number;
  /** How far out this name covers (default NAME_MILES) */
  miles?: number;
}

/** What people there call the area, where that beats a town name. */
export const REGION_NAMES: NamedPlace[] = [
  { name: "Twin Cities", state: "MN", lat: 44.95, lng: -93.1, miles: 40 },
  { name: "Central MN", state: "MN", lat: 46.4, lng: -95.1, miles: 70 },
  { name: "Chicagoland", state: "IL", lat: 41.85, lng: -88.0, miles: 40 },
  { name: "NW Indiana", state: "IN", lat: 41.45, lng: -87.4, miles: 35 },
  { name: "Long Island", state: "NY", lat: 40.85, lng: -73.0, miles: 40 },
  { name: "N. Virginia", state: "VA", lat: 38.9, lng: -77.35, miles: 35 },
  { name: "Western NC", state: "NC", lat: 35.4, lng: -82.5, miles: 50 },
  { name: "W. Kansas", state: "KS", lat: 38.9, lng: -100.3, miles: 90 },
  { name: "Central Coast", state: "CA", lat: 34.8, lng: -120.3, miles: 60 },
  { name: "N. Kentucky", state: "KY", lat: 39.0, lng: -84.5, miles: 30 },
  { name: "Southern NH", state: "NH", lat: 42.9, lng: -71.6, miles: 40 },
  { name: "Provo", state: "UT", lat: 40.23, lng: -111.66, miles: 20 },
  { name: "Providence", state: "RI", lat: 41.82, lng: -71.41, miles: 20 },
  { name: "Orlando", state: "FL", lat: 28.54, lng: -81.38, miles: 35 },
  { name: "Rehoboth Beach", state: "DE", lat: 38.72, lng: -75.08, miles: 25 },
];

const MERGE_MILES = 20;
const NAME_MILES = 35;

export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

export function buildMarkets(points: MarketPoint[], places: NamedPlace[]): Market[] {
  const sorted = [...points].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  const markets: Market[] = [];
  for (const p of sorted) {
    if (markets.some((m) => milesBetween(m, p) <= MERGE_MILES)) continue;
    const near = places
      .map((c) => ({ c, d: milesBetween(c, p) }))
      .filter((x) => x.d <= (x.c.miles ?? NAME_MILES))
      .sort((x, y) => x.d - y.d)[0]?.c;
    markets.push({
      name: near ? near.name : titleCase(p.city),
      state: near ? near.state : p.state,
      lat: p.lat,
      lng: p.lng,
      joinedAt: p.joinedAt,
    });
  }
  return markets;
}
