"use client";

import { useEffect, useState } from "react";
import { getMyPlanBill } from "@/app/actions/tote-business";
import PlanBillView from "@/components/rentals/PlanBillView";
import { billWords, type PlanBill } from "@/lib/plan-bill";

/** What this business pays, from Stripe. undefined while it loads. */
export function useMyPlanBill(): PlanBill | null | undefined {
  const [bill, setBill] = useState<PlanBill | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getMyPlanBill()
      .then((b) => live && setBill(b))
      .catch(() => live && setBill(null));
    return () => {
      live = false;
    };
  }, []);
  return bill;
}

export function MyPlanBill({ bill }: { bill: PlanBill | null | undefined }) {
  if (bill === undefined) return <p className="text-sm text-slate-400">Checking your billing…</p>;
  if (bill === null) return <p className="text-sm text-slate-400">We couldn&apos;t load your billing. Refresh to try again.</p>;
  return <PlanBillView bill={bill} offer={false} />;
}

export function MyBillLine() {
  const bill = useMyPlanBill();
  return bill ? <p className="mt-1 text-sm text-emerald-200/80">{billWords(bill).line}</p> : null;
}
