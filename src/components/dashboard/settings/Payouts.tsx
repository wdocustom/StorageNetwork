"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { connectStripe, getStripeDashboardLink } from "@/app/actions/stripe-connect";
import { Busy, Card, ErrorNote, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import type { Profile, StripeStatus } from "./types";

/** `status` is null while Stripe is still being asked */
export default function Payouts({ profile, status, interrupted }: { profile: Profile; status: StripeStatus | null; interrupted: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checking = !status && !!profile.stripe_account_id;
  const unknown = !!status?.error;

  const go = async (link: () => Promise<{ success: boolean; url?: string; error?: string }>) => {
    setBusy(true);
    setError(null);
    const r = await link().catch(() => null);
    if (r?.success && r.url) {
      window.location.href = r.url;
      return;
    }
    setBusy(false);
    setError(r?.error || "Couldn't reach Stripe. Please try again.");
  };

  return (
    <Card>
      {checking ? (
        <p className="flex items-center gap-2 text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Checking with Stripe
        </p>
      ) : status?.charges_enabled ? (
        <>
          <p className="flex items-center gap-2 text-lg font-extrabold text-white">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden /> You&apos;re set up to get paid
          </p>
          <p className="mt-1 text-slate-300">Customer payments go to your bank through Stripe.</p>
          <button type="button" disabled={busy} onClick={() => go(getStripeDashboardLink)} className={`${secondaryBtn} mt-4`}>
            <Busy on={busy}>Open Stripe</Busy>
          </button>
          <p className="mt-2 text-sm text-slate-400">See your payouts or change your bank account there.</p>
        </>
      ) : unknown && profile.stripe_account_id ? (
        <p className="text-slate-300">Couldn&apos;t check with Stripe just now. Refresh the page to try again.</p>
      ) : (
        <>
          <p className="text-lg font-extrabold text-white">
            {status?.details_submitted ? "Stripe is checking your details" : interrupted ? "Stripe isn't finished yet" : "Connect your bank to get paid"}
          </p>
          <p className="mt-1 text-slate-300">
            {status?.details_submitted
              ? "This can take a day or two. Open Stripe to see if they need anything else from you."
              : interrupted
                ? "Pick up where you left off."
                : "Stripe takes customer cards and sends the money to your bank. Have your ID and bank details handy; it takes about 5 minutes."}
          </p>
          <button type="button" disabled={busy} onClick={() => go(() => connectStripe(profile.id))} className={`${primaryBtn} mt-4`}>
            <Busy on={busy}>{status?.details_submitted ? "Check with Stripe" : interrupted ? "Finish with Stripe" : "Connect Stripe"}</Busy>
          </button>
          <p className="mt-3 text-sm text-slate-400">
            By connecting, you agree to the{" "}
            <a href="/legal/terms#contractor" target="_blank" className="text-slate-300 underline hover:text-white">
              contractor agreement
            </a>
            .
          </p>
        </>
      )}
      {profile.country === "CA" && <p className="mt-3 text-sm text-slate-400">Customers pay in Canadian dollars, paid out to your Canadian bank.</p>}
      <div className="mt-3 empty:hidden">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}
