// What counts as a valid delivery fee and deposit. The forms check as you
// type; the server checks again before saving.

export interface DeliveryInput {
  enabled: boolean;
  tiers: { max_miles: number; fee: number; enabled?: boolean }[];
  indoor: { enabled: boolean; fee: number };
}
export interface DepositInput {
  type: "percentage" | "flat";
  value: number;
}

const amount = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;

export function checkDelivery(d: DeliveryInput): string | null {
  let from = 0;
  for (const t of d.tiers) {
    if (!amount(t.max_miles) || t.max_miles <= from) return "Each distance needs to be farther than the one before it.";
    if (!amount(t.fee)) return "Delivery fees need to be zero or more.";
    from = t.max_miles;
  }
  if (d.enabled && d.tiers.length === 0) return "Add at least one distance, or turn delivery fees off.";
  if (!amount(d.indoor.fee)) return "The indoor fee needs to be zero or more.";
  return null;
}

export function checkDeposit(d: DepositInput): string | null {
  if (d.type === "percentage") {
    if (!amount(d.value) || d.value < 15) return "The deposit needs to be at least 15%.";
    if (d.value > 100) return "The deposit can't be more than 100%.";
    return null;
  }
  return d.type === "flat" && amount(d.value) && d.value >= 1 ? null : "The deposit needs to be at least $1.";
}
