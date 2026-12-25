"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { ChevronRight, Share2 } from "lucide-react";
import { roundMoney } from "@/utils/mathHelpers";
import Link from "next/link";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";

interface NetworkPassiveIncomeProps {
  userId: string;
}

export default function NetworkPassiveIncome({ userId }: NetworkPassiveIncomeProps) {
  const supabase = getSupabaseBrowserClient();
  const [paidCount, setPaidCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchBounties() {
      const [paidRes, pendingRes] = await Promise.all([
        supabase
          .from("leads")
          .select("bounty_amount")
          .eq("referring_installer_id", userId)
          .eq("bounty_status", "paid"),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("referring_installer_id", userId)
          .eq("bounty_status", "pending"),
      ]);

      if (!paidRes.error && paidRes.data) {
        setPaidCount(paidRes.data.length);
        const sum = paidRes.data.reduce(
          (acc, row) => acc + (typeof row.bounty_amount === "number" ? row.bounty_amount : 15),
          0
        );
        setTotalEarnings(roundMoney(sum));
      }
      if (!pendingRes.error && pendingRes.count !== null) setPendingCount(pendingRes.count);
      setLoading(false);
    }

    fetchBounties();
  }, [supabase, userId]);

  const hasActivity = paidCount > 0 || pendingCount > 0;

  return (
    <Link href="/dashboard/referrals" className="flex min-h-14 items-center gap-3 rounded-2xl bg-slate-900 px-4 hover:bg-slate-800/60">
      <Share2 className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
      <span className="font-semibold text-white">Referrals</span>
      <span className="min-w-0 flex-1 truncate text-right text-sm text-slate-400">
        {loading ? (
          ""
        ) : hasActivity ? (
          <>
            <CurrencySymbol />
            {totalEarnings.toLocaleString()} earned{pendingCount > 0 ? `, ${pendingCount} pending` : ""}
          </>
        ) : (
          "When you send out-of-area customers"
        )}
      </span>
      <ChevronRight className="-ml-1 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </Link>
  );
}
