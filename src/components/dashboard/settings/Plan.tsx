"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cancelProSubscription, createCustomerPortalSession, getPendingBountySummary, getProSubscriptionStatus, reactivateProSubscription } from "@/app/actions/pro-subscription";
import { Busy, Card, ErrorNote, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { PRO_FREE_PROMO, PRO_MONTHLY_PRICE } from "@/config/pro-pricing";
import { useCurrency } from "@/components/currency/CurrencyContext";

interface Sub {
  status?: string;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const NONE = "No active subscription";

export default function Plan({ userId, notice }: { userId: string; notice?: string }) {
  const { usdSymbol } = useCurrency();
  // undefined: loading. null: no subscription
  const [sub, setSub] = useState<Sub | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [owed, setOwed] = useState<{ count: number; estimatedValue: number } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const r = await getProSubscriptionStatus(userId).catch(() => null);
    if (r?.success) setSub(r);
    else if (r?.error === NONE) setSub(null);
    else setFailed(true);
  }, [userId]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async <T extends { success: boolean; error?: string }>(what: Promise<T>, then: (r: T) => void) => {
    setBusy(true);
    setError(null);
    const r = await what.catch(() => null);
    if (r?.success) then(r);
    else setError(r?.error || "That didn't work. Please try again.");
    setBusy(false);
  };
  const billing = () =>
    run(createCustomerPortalSession(userId), (r) => {
      if (r.url) window.location.href = r.url;
    });

  if (failed)
    return (
      <Card>
        <p className="mb-3 text-slate-300">Couldn&apos;t load your plan.</p>
        <button type="button" onClick={load} className={secondaryBtn}>
          Try again
        </button>
      </Card>
    );
  if (sub === undefined) return <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-slate-400" aria-label="Loading your plan" />;

  const live = sub && ["active", "trialing", "past_due", "unpaid", "incomplete"].includes(sub.status ?? "");
  const unpaid = sub && ["past_due", "unpaid", "incomplete"].includes(sub.status ?? "");
  const until = sub?.currentPeriodEnd ? day(sub.currentPeriodEnd) : null;

  return (
    <>
      {notice && (
        <p role="status" className="rounded-xl bg-slate-800 px-4 py-3 font-semibold text-white">
          {notice}
        </p>
      )}
      <Card title="Pro">
        {!live ? (
          <p className="text-slate-300">{PRO_FREE_PROMO ? "Pro is free right now, so you're not being billed." : "You don't have a paid plan."}</p>
        ) : unpaid ? (
          <p className="font-semibold text-yellow-400">Your last payment didn&apos;t go through. Update your card to keep Pro.</p>
        ) : sub!.cancelAtPeriodEnd ? (
          <p className="text-slate-300">
            Canceled. You won&apos;t be billed again{until ? `, and your last paid day is ${until}` : ""}.{" "}
            {PRO_FREE_PROMO ? "You stay on Pro for free while it's free for everyone." : "After that your account is paused and your links stop working."}
          </p>
        ) : (
          <p className="text-slate-300">
            {usdSymbol}
            {PRO_MONTHLY_PRICE} a month{until ? `. Your next bill is ${until}.` : "."}
          </p>
        )}
        <p className="mt-2 text-sm text-slate-400">Bookings from your own link have a 3% fee.</p>
        <div className="mt-4 space-y-2 empty:hidden">
          <ErrorNote>{error}</ErrorNote>
          {live &&
            (sub!.cancelAtPeriodEnd ? (
              <button type="button" disabled={busy} onClick={() => run(reactivateProSubscription(userId), () => setSub({ ...sub, cancelAtPeriodEnd: false }))} className={primaryBtn}>
                <Busy on={busy}>Keep my subscription</Busy>
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={billing} className={unpaid ? primaryBtn : secondaryBtn}>
                <Busy on={busy && !ending}>{unpaid ? "Update your card" : "Card and receipts"}</Busy>
              </button>
            ))}
        </div>
      </Card>
      {live && !sub!.cancelAtPeriodEnd && (
        <>
          {!ending ? (
            <button
              type="button"
              className={`${quietBtn} px-1 !text-slate-400 hover:!text-white`}
              onClick={() => {
                setEnding(true);
                getPendingBountySummary(userId).then(setOwed).catch(() => {});
              }}
            >
              Cancel subscription
            </button>
          ) : (
            <Card title="Cancel your subscription?">
              <p className="text-slate-300">
                {PRO_FREE_PROMO ? "You won't be billed again, and you stay on Pro for free while it's free for everyone." : `You keep Pro${until ? ` until ${until}` : ""}. After that your account is paused.`}
              </p>
              {!!owed?.count && (
                <p className="mt-2 font-semibold text-yellow-400">
                  You have {owed.count} referral {owed.count === 1 ? "payment" : "payments"} still waiting, about {usdSymbol}
                  {Math.round(owed.estimatedValue).toLocaleString()}. You lose {owed.count === 1 ? "it" : "them"} when your subscription ends.
                </p>
              )}
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  className={`${secondaryBtn} !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}
                  onClick={() =>
                    run(cancelProSubscription(userId), (r) => {
                      setSub({ ...sub, cancelAtPeriodEnd: true, currentPeriodEnd: r.cancelDate });
                      setEnding(false);
                    })
                  }
                >
                  <Busy on={busy}>Cancel subscription</Busy>
                </button>
                <button type="button" onClick={() => setEnding(false)} className={secondaryBtn}>
                  Keep it
                </button>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}
