// Delivery charges by distance: "More than 30 miles: $30, more than 40
// miles: $45". Miles are from the business's home ZIP to the delivery ZIP
// (straight line, ZIP center to ZIP center), the way installers' delivery
// fees work. Within the first distance, delivery costs nothing extra.

export interface ToteDistanceFee {
  /** Applies to deliveries farther than this many miles */
  over_miles: number;
  price_cents: number;
}

export const DISTANCE_FEE_LIMITS = { maxFees: 5, maxMiles: 85, maxPriceCents: 50_000 };

/** Saved distance charges, closest first, or null with the first problem. Each farther step must cost more. */
export function normalizeDistanceFees(raw: unknown, radiusMiles?: number | null): { ok: true; fees: ToteDistanceFee[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, fees: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "Couldn't read the delivery charges." };
  if (raw.length > DISTANCE_FEE_LIMITS.maxFees) return { ok: false, error: `Add up to ${DISTANCE_FEE_LIMITS.maxFees} delivery charges.` };
  const fees: ToteDistanceFee[] = [];
  for (const r of raw as { over_miles?: unknown; price_cents?: unknown }[]) {
    const miles = Math.round(Number(r?.over_miles));
    const price = Math.round(Number(r?.price_cents));
    if (!Number.isFinite(miles) || miles < 1 || miles >= DISTANCE_FEE_LIMITS.maxMiles) return { ok: false, error: "Enter the miles for each delivery charge, like 30." };
    if (radiusMiles && miles >= radiusMiles) return { ok: false, error: `You deliver up to ${radiusMiles} miles, so a charge has to start closer than that.` };
    if (!Number.isFinite(price) || price < 100 || price > DISTANCE_FEE_LIMITS.maxPriceCents) return { ok: false, error: "Enter a price for each delivery charge, $1 to $500." };
    fees.push({ over_miles: miles, price_cents: price });
  }
  fees.sort((a, b) => a.over_miles - b.over_miles);
  for (let i = 1; i < fees.length; i++) {
    if (fees[i].over_miles === fees[i - 1].over_miles) return { ok: false, error: `You have two charges for more than ${fees[i].over_miles} miles.` };
    if (fees[i].price_cents <= fees[i - 1].price_cents) return { ok: false, error: "Farther deliveries should cost more than closer ones." };
  }
  return { ok: true, fees };
}

/** Saved charges as stored (bad rows dropped), closest first. */
export function readDistanceFees(raw: unknown): ToteDistanceFee[] {
  if (!Array.isArray(raw)) return [];
  return (raw as ToteDistanceFee[])
    .filter((f) => Number.isFinite(f?.over_miles) && Number.isFinite(f?.price_cents) && f.price_cents > 0)
    .sort((a, b) => a.over_miles - b.over_miles);
}

/** The charge for a delivery this many miles away (the farthest step it's past), or null if none applies. */
export function distanceFeeFor(fees: ToteDistanceFee[], miles: number | null | undefined): ToteDistanceFee | null {
  if (miles == null || !Number.isFinite(miles)) return null;
  let hit: ToteDistanceFee | null = null;
  for (const f of readDistanceFees(fees)) if (miles > f.over_miles) hit = f;
  return hit;
}

/** How the charge reads on the order and receipt. */
export function distanceFeeLabel(f: ToteDistanceFee): string {
  return `Delivery over ${f.over_miles} miles`;
}

/** "Free delivery within 30 miles. More than 30 miles: $30. More than 40 miles: $45." */
export function distanceFeeSummary(fees: ToteDistanceFee[], fmt: (cents: number) => string): string {
  const list = readDistanceFees(fees);
  if (!list.length) return "";
  return [`Free delivery within ${list[0].over_miles} miles.`, ...list.map((f) => `More than ${f.over_miles} miles: ${fmt(f.price_cents)}.`)].join(" ");
}
