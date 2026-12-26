"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { proposeAffiliateAgreement, rejectAffiliateApplication } from "@/app/actions/affiliate-program";
import { formatAgreementConfig, formatAgreementDuration, type AgreementConfig, type AgreementConfigTier } from "@/types/affiliate";
import { TurnDown } from "@/components/admin/TurnDown";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";
import { Field, MoneyInput, NumberInput } from "@/components/dashboard/settings/kit";

type CutType = "flat" | "percentage" | "tiered";
const CUTS: [CutType, string][] = [
  ["flat", "A set amount"],
  ["percentage", "A percentage"],
  ["tiered", "Changes as they grow"],
];

const DEFAULT_TERMS = `# Affiliate Agreement

Thank you for joining our affiliate program. This agreement covers:

- The cut you earn on installers you successfully recruit who become and remain Pro subscribers.
- The duration of those earnings.
- Your obligations as an affiliate: honest recruiting, no spam, no misrepresentation, and good-faith referrals only.

Either party may terminate this agreement at any time with reasonable notice. Termination ends future cuts but does not claw back already-earned amounts.

By accepting this agreement, you confirm you understand the cut structure shown above and agree to recruit installers honestly and in good faith.`;

const num = (v: string) => Number(v) || 0;
const cents = (v: string) => Math.round(num(v) * 100);

/** Set what they earn and send the agreement, or turn them down */
export default function Decide({ applicationId, name }: { applicationId: string; name: string }) {
  const router = useRouter();
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cut, setCut] = useState<CutType>("flat");
  const [amount, setAmount] = useState("35");
  const [basis, setBasis] = useState<"per_active_recruit_per_month" | "per_invoice">("per_active_recruit_per_month");
  const [percent, setPercent] = useState("30");
  const [tiers, setTiers] = useState<{ max: string; amount: string }[]>([
    { max: "25", amount: "35" },
    { max: "", amount: "25" },
  ]);
  const [bonus, setBonus] = useState("0");
  const [months, setMonths] = useState("");
  const setTier = (i: number, patch: Partial<{ max: string; amount: string }>) => setTiers((all) => all.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  const config = (): AgreementConfig => {
    const signup = cents(bonus) > 0 ? { signup_bonus_cents: cents(bonus) } : {};
    if (cut === "flat") return { type: "flat", flat_amount_cents: cents(amount), flat_basis: basis, ...signup };
    if (cut === "percentage") return { type: "percentage", percent: num(percent), ...signup };
    return {
      type: "tiered",
      // The last one has no limit
      tiers: tiers.map<AgreementConfigTier>((t, i) => ({ max_active: i === tiers.length - 1 ? null : num(t.max), amount_cents: cents(t.amount) })),
      basis: "per_active_recruit_per_month",
      ...signup,
    };
  };
  const lasts = num(months) > 0 ? num(months) : null;

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await proposeAffiliateAgreement({ applicationId, agreementConfig: config(), durationMonths: lasts, termsMarkdown: terms, internalNotes: notes.trim() || undefined }).catch(() => ({
      success: false as const,
      error: "That didn't go through. Try again.",
    }));
    if (r.success) return router.replace("/dashboard/admin/affiliates");
    setBusy(false);
    setError(r.error ?? "That didn't go through. Try again.");
  };

  return (
    <>
      <section className="space-y-4 rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">What they&apos;ll earn</h2>
        <div role="radiogroup" aria-label="How they earn" className="grid gap-2 sm:grid-cols-3">
          {CUTS.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={cut === k} onClick={() => setCut(k)} className={`min-h-12 rounded-xl px-3 font-bold ${cut === k ? "bg-slate-100 text-slate-950" : "bg-slate-800 text-white hover:bg-slate-700"}`}>
              {label}
            </button>
          ))}
        </div>

        {cut === "flat" && (
          <>
            <Field label="Amount">
              <MoneyInput label="Amount" value={amount} onChange={setAmount} />
            </Field>
            <Field label="Paid for">
              <select value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)} className={inputCls}>
                <option value="per_active_recruit_per_month">Each installer on Pro, every month</option>
                <option value="per_invoice">Each Pro bill an installer pays</option>
              </select>
            </Field>
          </>
        )}
        {cut === "percentage" && (
          <Field label="Percent of each Pro bill">
            <span className="flex items-center gap-2">
              <input type="text" inputMode="decimal" aria-label="Percent" value={percent} onChange={(e) => /^\d{0,3}\.?\d?$/.test(e.target.value) && setPercent(e.target.value)} className={`${inputCls} !w-24 text-center font-semibold`} /> <span className="text-slate-300">%</span>
            </span>
          </Field>
        )}
        {cut === "tiered" && (
          <div className="space-y-2">
            <p className="text-slate-300">By how many of their installers are on Pro. Earlier installers keep their rate when they pass a step.</p>
            {tiers.map((t, i) => {
              const last = i === tiers.length - 1;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  {last ? <span className="w-32 text-slate-300">More than that</span> : <span className="flex w-32 items-center gap-2 text-slate-300">Up to <NumberInput label="Installers" value={t.max} onChange={(max) => setTier(i, { max })} className="w-16" /></span>}
                  <MoneyInput label="Each month" value={t.amount} onChange={(a) => setTier(i, { amount: a })} className="w-28" />
                  <span className="text-slate-300">each</span>
                  {!last && tiers.length > 2 && (
                    <button type="button" aria-label="Remove this step" onClick={() => setTiers((all) => all.filter((_, j) => j !== i))} className="flex h-11 w-11 items-center justify-center text-slate-400 hover:text-red-300">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
            <button type="button" onClick={() => setTiers((all) => [...all.slice(0, -1), { max: "50", amount: "30" }, all[all.length - 1]])} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-yellow-400">
              <Plus className="h-4 w-4" aria-hidden /> Add a step
            </button>
          </div>
        )}
        <Field label="One-time bonus" hint="Paid when an installer they bring in pays their first bill. Leave it at 0 for none.">
          <MoneyInput label="One-time bonus" value={bonus} onChange={setBonus} />
        </Field>
        <Field label="How many months it lasts" hint="Leave it empty for no end date.">
          <NumberInput label="Months" value={months} onChange={setMonths} />
        </Field>
        <p className="rounded-xl bg-slate-950 p-3.5 text-slate-200">
          {name} earns: {formatAgreementConfig(config())} {lasts ? `Lasts ${formatAgreementDuration(lasts)}.` : "No end date."}
        </p>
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
      <TurnDown name={name} done="/dashboard/admin/affiliates" onReject={(n) => rejectAffiliateApplication({ applicationId, internalNotes: n || undefined })} />
    </>
  );
}
