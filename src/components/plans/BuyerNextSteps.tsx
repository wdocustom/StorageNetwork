"use client";

// What a tote plan buyer might want next, on their plan's page and in My
// Builds: the Mini plans at the owner price (until they own them) and giving
// the plans to someone. The ladder jig has its own card, above the build.

import Link from "next/link";
import { ChevronRight, Gift, LayoutGrid } from "lucide-react";
import { trackPlanEvent } from "@/lib/plan-events";
import { TOTE_RACKS_PATH, formatPlanPrice } from "@/lib/tote-plans";

export interface MiniOffer {
  href: string;
  /** Owner price, cents */
  price: number;
}

const card = "flex items-center gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 transition hover:border-yellow-400/50";
const icon = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10";

export default function BuyerNextSteps({ mini }: { mini?: MiniOffer }) {
  return (
    <>
      {mini && (
        <Link href={mini.href} onClick={() => trackPlanEvent("buyer_next_click", "mini")} className={card}>
          <span className={icon}>
            <LayoutGrid className="h-5 w-5 text-yellow-400" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-white">Small totes too? Add the Mini plans</span>
            <span className="block text-xs text-stone-400">
              Racks for 6.5 qt totes, every mini size, for life. {formatPlanPrice(mini.price)} for plan owners.
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
        </Link>
      )}
      <Link href={`${TOTE_RACKS_PATH}#gift`} onClick={() => trackPlanEvent("buyer_next_click", "gift")} className={card}>
        <span className={icon}>
          <Gift className="h-5 w-5 text-yellow-400" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">Know someone who&apos;d build one?</span>
          <span className="block text-xs text-stone-400">Give the plans as a gift. They get their own link and lifetime access.</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
      </Link>
    </>
  );
}
