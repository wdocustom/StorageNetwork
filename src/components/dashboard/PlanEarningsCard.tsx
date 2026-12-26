"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLAN EARNINGS: the Settings screen for installers who've received a
// plan-sale split (referrals from their designer / quote page / quote
// email, or sales of their bestseller designs). Everyone else
// has no row for it.
// ═══════════════════════════════════════════════════════════════════════════

import { Card } from "@/components/dashboard/ui";
import type { MyPlanEarnings } from "@/app/actions/plan-split-earnings";
import { BESTSELLER_PRESETS } from "@/lib/presets";
import { useCurrency } from "@/components/currency/CurrencyContext";

/** Plan-split earnings are paid by the platform in USD — "US$" on a CAD dashboard. */
export const money = (cents: number, sym = "$") => `${sym}${(cents / 100).toFixed(2)}`;

export function splitLabel(reason: "referral" | "bestseller", bestsellers: string[]): string {
  if (reason === "referral") return "Referral";
  const names = bestsellers.map((id) => BESTSELLER_PRESETS.find((p) => p.id === id)?.name ?? id);
  return names.join(" + ") || "Bestseller";
}

export const STATUS_STYLE: Record<string, string> = {
  paid: "bg-emerald-500/10 text-emerald-400",
  pending: "bg-yellow-400/10 text-yellow-300",
  failed: "bg-red-500/10 text-red-400",
};

const RESULT = { paid: "Paid", pending: "On the way", failed: "On the way" } as const;

export default function PlanEarningsCard({ data }: { data: MyPlanEarnings }) {
  const usd = useCurrency().usdSymbol;
  return (
    <>
      <Card>
        <p className="text-slate-300">Your share of build plans sold through your links or from your designs, paid to your Stripe account.</p>
        <dl className="mt-4 flex justify-between gap-3">
          {[
            ["Paid to you", money(data.paidCents, usd)],
            ["On the way", money(data.owedCents, usd)],
            ["Plans sold", String(data.sales)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-slate-400">{label}</dt>
              <dd className="text-xl font-extrabold text-white">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <ul className="divide-y divide-slate-800 rounded-2xl bg-slate-900">
        {data.recent.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-white">{splitLabel(r.reason, r.bestsellers)}</span>
              <span className="block text-sm text-slate-400">{new Date(r.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
            </span>
            <span className="text-right">
              <span className="block font-bold text-white">{money(r.cents, usd)}</span>
              <span className={`block text-sm ${r.status === "paid" ? "text-emerald-400" : "text-slate-400"}`}>{RESULT[r.status]}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
