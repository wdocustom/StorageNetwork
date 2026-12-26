import { BESTSELLER_PRESETS } from "@/lib/presets";

/** What a plan-sale share was for */
export function splitLabel(reason: "referral" | "bestseller", bestsellers: string[]): string {
  if (reason === "referral") return "Referral";
  const names = bestsellers.map((id) => BESTSELLER_PRESETS.find((p) => p.id === id)?.name ?? id);
  return names.join(" + ") || "Bestseller";
}
