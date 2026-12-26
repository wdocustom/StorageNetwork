"use client";

// The installer's discount codes: Settings, and the drawer in Marketing's
// "offer something" step.

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createDiscountCode, deleteDiscountCode, getInstallerDiscountCodes, toggleDiscountCode, type DiscountCode } from "@/app/actions/discount-codes";
import { Busy, CopyButton, ErrorNote, inputCls, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { Choices } from "@/components/dashboard/marketing/ui";
import { Field, MoneyInput, NumberInput, Switch, asNumber, plain } from "@/components/dashboard/settings/kit";
import { useCurrency } from "@/components/currency/CurrencyContext";

const KINDS = [
  ["percent", "Percent off"],
  ["fixed", "Money off"],
] as const;
const EMPTY = { code: "", type: "percent" as "percent" | "fixed", value: "", uses: "", ends: "", units: "" };
const smallBtn = "min-h-11 rounded-lg px-2 text-sm font-semibold text-slate-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** The end of the picked day where the installer is, not midnight in London */
const endOfDay = (day: string) => new Date(`${day}T23:59:59`).toISOString();

export default function DiscountCodesCard({ userId }: { userId: string }) {
  const { symbol } = useCurrency();
  const [codes, setCodes] = useState<DiscountCode[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [v, setV] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const r = await getInstallerDiscountCodes(userId).catch(() => null);
    if (r?.success) setCodes(r.codes ?? []);
    else setFailed(true);
  }, [userId]);
  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    const value = asNumber(v.value);
    if (!v.code) return setError("Give your code a name, like SAVE10.");
    if (!value) return setError("Fill in how much it takes off.");
    setBusy(true);
    setError(null);
    const r = await createDiscountCode({
      installerId: userId,
      code: v.code,
      discountType: v.type,
      discountValue: value,
      maxUses: Number(v.uses) || null,
      expiresAt: v.ends ? endOfDay(v.ends) : null,
      minUnits: Number(v.units) > 1 ? Number(v.units) : null,
    }).catch(() => null);
    setBusy(false);
    if (!r?.success || !r.code) return setError(r?.error || "That didn't save. Please try again.");
    setCodes([r.code, ...(codes ?? [])]);
    setV(EMPTY);
    setAdding(false);
  };

  const change = async (code: DiscountCode, to: "on" | "off" | "gone") => {
    setError(null);
    const r = await (to === "gone" ? deleteDiscountCode(code.id, userId) : toggleDiscountCode(code.id, userId, to === "on")).catch(() => null);
    if (!r?.success) return setError(r?.error || "That didn't work. Please try again.");
    setDeleting(null);
    setCodes((c) => (c ?? []).flatMap((x) => (x.id !== code.id ? [x] : to === "gone" ? [] : [{ ...x, active: to === "on" }])));
  };

  if (failed)
    return (
      <div className="space-y-3">
        <ErrorNote>Couldn&apos;t load your codes.</ErrorNote>
        <button type="button" onClick={load} className={secondaryBtn}>
          Try again
        </button>
      </div>
    );
  if (!codes) return <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-slate-400" aria-label="Loading your codes" />;

  const first = codes.length === 0;
  return (
    <div className="space-y-3">
      {adding || first ? (
        <div className="space-y-4 rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-800">
          <p className="text-slate-300">Customers type the code when they book from your link.</p>
          <Field label="Code">
            <input
              value={v.code}
              maxLength={20}
              placeholder="SAVE10"
              autoCapitalize="characters"
              autoComplete="off"
              onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase().replace(/\s/g, "") })}
              className={`${inputCls} font-bold`}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Choices label="Kind of discount" value={v.type} options={KINDS} onChange={(type) => setV({ ...v, type })} />
            <MoneyInput label="How much off" value={v.value} onChange={(value) => setV({ ...v, value })} suffix={v.type === "percent" ? "%" : undefined} placeholder={v.type === "percent" ? "10" : "25"} className="w-28" />
          </div>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-yellow-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">Set limits</summary>
            <div className="space-y-4 pt-2">
              <Field label="Last day it works">
                <input type="date" value={v.ends} min={today()} onChange={(e) => setV({ ...v, ends: e.target.value })} className={`${inputCls} [color-scheme:dark]`} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Times it can be used">
                  <NumberInput label="Times it can be used" value={v.uses} onChange={(uses) => setV({ ...v, uses })} placeholder="No limit" className="w-full" />
                </Field>
                <Field label="Fewest racks in the order">
                  <NumberInput label="Fewest racks in the order" value={v.units} onChange={(units) => setV({ ...v, units })} placeholder="Any" className="w-full" />
                </Field>
              </div>
            </div>
          </details>
          <ErrorNote>{error}</ErrorNote>
          <button type="button" onClick={create} disabled={busy} className={primaryBtn}>
            <Busy on={busy}>Make this code</Busy>
          </button>
          {!first && (
            <button type="button" onClick={() => setAdding(false)} className={secondaryBtn}>
              Cancel
            </button>
          )}
        </div>
      ) : (
        <>
          <button type="button" onClick={() => setAdding(true)} className={secondaryBtn}>
            New code
          </button>
          <ErrorNote>{error}</ErrorNote>
        </>
      )}

      {codes.length > 0 && (
        <ul className="divide-y divide-slate-800 rounded-2xl bg-slate-900 ring-1 ring-slate-800">
          {codes.map((c) => {
            const ended = !!c.expires_at && new Date(c.expires_at) < new Date();
            const used = c.max_uses !== null && c.current_uses >= c.max_uses;
            const works = c.active && !ended && !used;
            const facts = [
              ended ? "Ended" : used ? "All used up" : !c.active ? "Off" : null,
              c.max_uses !== null ? `Used ${c.current_uses} of ${c.max_uses} times` : c.current_uses ? `Used ${c.current_uses} ${c.current_uses === 1 ? "time" : "times"}` : "Not used yet",
              c.min_units ? `${c.min_units} or more racks` : null,
              c.expires_at && !ended ? `Works through ${new Date(c.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : null,
            ].filter(Boolean);
            return (
              <li key={c.id} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className={`min-w-0 flex-1 ${works ? "" : "opacity-60"}`}>
                    <span className="block break-words text-lg font-extrabold text-white">{c.code}</span>
                    <span className="block text-slate-300">{c.discount_type === "percent" ? `${plain(c.discount_value)}% off` : `${symbol}${plain(c.discount_value)} off`}</span>
                  </span>
                  {!ended && !used && <Switch label={`${c.code} on`} on={c.active} onChange={(on) => change(c, on ? "on" : "off")} />}
                </div>
                <p className="text-sm text-slate-400">{facts.join(". ")}</p>
                {deleting === c.id ? (
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => change(c, "gone")} className={`${secondaryBtn} !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}>
                      Delete it
                    </button>
                    <button type="button" onClick={() => setDeleting(null)} className={secondaryBtn}>
                      Keep it
                    </button>
                  </div>
                ) : (
                  <div className="-mx-2 flex">
                    {works && <CopyButton text={c.code} label="Copy" className={smallBtn} />}
                    <button type="button" onClick={() => setDeleting(c.id)} className={smallBtn}>
                      Delete
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
