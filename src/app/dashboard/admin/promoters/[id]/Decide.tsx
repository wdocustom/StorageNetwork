"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { proposePromoterAgreement, rejectPromoterApplication } from "@/app/actions/admin-promoter-management";
import { TurnDown } from "@/components/admin/TurnDown";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";
import { Field } from "@/components/dashboard/settings/kit";

const DEFAULT_TERMS = `# Promoter Agreement

Thank you for joining the Storage Network promoter program. This agreement covers:

- The percentage you earn on every plan sale that comes through your referral link.
- How and when you're paid (directly to your connected Stripe account, automatically).
- Your obligations as a promoter: honest promotion, no spam, no misrepresentation, and good-faith referrals only.

Either party may terminate this agreement at any time with reasonable notice. Termination ends future commissions but does not claw back already-earned amounts.

By accepting this agreement, you confirm you understand the commission rate shown above and agree to promote honestly and in good faith.`;

/** Set their percentage and send the agreement, or turn them down */
export default function Decide({ applicationId, name }: { applicationId: string; name: string }) {
  const router = useRouter();
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [percent, setPercent] = useState("15");

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await proposePromoterAgreement({ applicationId, percent: Number(percent) || 0, termsMarkdown: terms, internalNotes: notes.trim() || undefined }).catch(() => ({
      success: false as const,
      error: "That didn't go through. Try again.",
    }));
    if (r.success) return router.replace("/dashboard/admin/promoters");
    setBusy(false);
    setError(r.error ?? "That didn't go through. Try again.");
  };

  return (
    <>
      <section className="space-y-4 rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">What they&apos;ll earn</h2>
        <Field label="Percent of each plan they sell">
          <span className="flex items-center gap-2">
            {/* Half percents are fine here */}
            <input type="text" inputMode="decimal" value={percent} onChange={(e) => /^\d{0,3}\.?\d?$/.test(e.target.value) && setPercent(e.target.value)} className={`${inputCls} !w-24 text-center font-semibold`} />
            <span className="text-slate-300">%</span>
          </span>
        </Field>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-yellow-400 [&::-webkit-details-marker]:hidden">Edit the agreement&apos;s wording</summary>
          <textarea aria-label="Agreement wording" value={terms} onChange={(e) => setTerms(e.target.value)} rows={12} className={`${inputCls} py-3 text-sm`} />
        </details>
        <Field label="Notes for yourself, if you want">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputCls} py-3`} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <button type="button" disabled={busy} onClick={send} className={primaryBtn}>
          <Busy on={busy}>Approve and send agreement</Busy>
        </button>
        <p className="text-center text-sm text-slate-400">They get an email and have to accept it before anything starts.</p>
      </section>
      <TurnDown name={name} done="/dashboard/admin/promoters" onReject={(n) => rejectPromoterApplication({ applicationId, internalNotes: n || undefined })} />
    </>
  );
}
