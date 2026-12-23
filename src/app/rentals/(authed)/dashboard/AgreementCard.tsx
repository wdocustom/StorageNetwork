"use client";

// Settings: the rental agreement customers sign at checkout. One
// template for everyone; the business fills in its legal name, county,
// fees and cancellation policy.

import { useState } from "react";
import { ExternalLink, FileSignature, Loader2 } from "lucide-react";
import { updateToteAgreement, type ToteBusiness } from "@/app/actions/tote-business";
import { DEFAULT_TERMS, resolveTerms, stateName, type AgreementTerms } from "@/lib/tote-agreement";
import { storefrontUrl } from "@/lib/tote-business";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-yellow-400";
const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";

const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));
const toCents = (s: string) => (s.trim() === "" ? null : Math.round(Number(s.replace(/[$,\s]/g, "")) * 100));

function Money({ value, onChange, labelText, placeholder }: { value: string; onChange: (v: string) => void; labelText: string; placeholder?: string }) {
  return (
    <label>
      <span className={label}>{labelText}</span>
      <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
        <span className="pl-3 text-sm text-slate-500">$</span>
        <input className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-sm text-white outline-none placeholder:text-slate-500" inputMode="decimal" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </label>
  );
}

function Num({ value, onChange, labelText, suffix }: { value: string; onChange: (v: string) => void; labelText: string; suffix: string }) {
  return (
    <label>
      <span className={label}>{labelText}</span>
      <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
        <input className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-white outline-none" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />
        <span className="pr-3 text-sm text-slate-500">{suffix}</span>
      </div>
    </label>
  );
}

export default function AgreementCard({ biz, setBiz, previewKey }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; previewKey: string }) {
  // Opens even while the site is a draft
  const agreementUrl = `${storefrontUrl(biz.slug)}/agreement?preview=${previewKey}`;
  const t = resolveTerms(biz.agreement_terms);
  const [legalName, setLegalName] = useState(biz.legal_name ?? "");
  const [county, setCounty] = useState(biz.legal_county ?? "");
  const [f, setF] = useState({
    week: dollars(t.extra_week_cents),
    weekAhead: dollars(t.extra_week_advance_cents),
    damaged: dollars(t.damaged_tote_cents),
    missing: dollars(t.missing_tote_cents),
    lid: dollars(t.lid_cents),
    dollies: t.dolly_cents !== null,
    dolly: dollars(t.dolly_cents ?? 10000),
    blankets: t.blanket_cents !== null,
    blanket: dollars(t.blanket_cents ?? 1000),
    fullHours: String(t.full_refund_hours),
    partialPct: String(t.partial_refund_pct),
    reschedule: String(t.reschedule_hours),
    grace: String(t.missing_grace_days),
  });
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const state = stateName(biz.state);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const terms: Partial<Record<keyof AgreementTerms, number | null>> = {
      extra_week_cents: toCents(f.week) ?? DEFAULT_TERMS.extra_week_cents,
      extra_week_advance_cents: toCents(f.weekAhead),
      damaged_tote_cents: toCents(f.damaged) ?? 0,
      missing_tote_cents: toCents(f.missing) ?? 0,
      lid_cents: toCents(f.lid),
      dolly_cents: f.dollies ? (toCents(f.dolly) ?? 0) : null,
      blanket_cents: f.blankets ? (toCents(f.blanket) ?? 0) : null,
      full_refund_hours: Number(f.fullHours || 0),
      partial_refund_pct: Number(f.partialPct || 0),
      reschedule_hours: Number(f.reschedule || 0),
      missing_grace_days: Number(f.grace || 0),
    };
    if (Object.values(terms).some((v) => v !== null && !Number.isFinite(v))) return setMsg({ ok: false, text: "Check the fees: numbers only." });
    setBusy(true);
    setMsg(null);
    const res = await updateToteAgreement({ legalName, county, terms }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setBiz(res.business);
    setMsg({ ok: true, text: "Saved. New bookings sign this version." });
  };

  return (
    <form onSubmit={save} className={`${card} space-y-5`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <FileSignature className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold">Rental agreement</h2>
          <p className="text-sm text-slate-400">
            Customers sign it when they book: a checkbox and their typed name. You keep a signed copy with every booking.
          </p>
        </div>
        <a
          href={agreementUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden shrink-0 items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700 sm:flex"
        >
          <ExternalLink className="h-4 w-4" /> Read it
        </a>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={label}>Legal business name</span>
          <input className={input} value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder={`${biz.name} LLC`} maxLength={120} />
        </label>
        <label>
          <span className={label}>County, for disputes</span>
          <input className={input} value={county} onChange={(e) => setCounty(e.target.value)} placeholder="Douglas" maxLength={60} />
        </label>
        <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">
          {state
            ? `Governed by ${state} law${county.trim() ? `, with disputes in ${county.trim().replace(/\s+county$/i, "")} County courts` : ""}.`
            : "Add your state under business details to set the governing law."}
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">Fees</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Money labelText="Damaged tote" value={f.damaged} onChange={set("damaged")} />
          <Money labelText="Missing tote" value={f.missing} onChange={set("missing")} />
          <Money labelText="Lost or damaged lid" value={f.lid} onChange={set("lid")} placeholder="No separate fee" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Money labelText="Extra week, set up in advance" value={f.weekAhead} onChange={set("weekAhead")} placeholder="Same as below" />
          <Money labelText="Extra week, kept past pickup" value={f.week} onChange={set("week")} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          The advance rate only sets what the agreement says. To let customers add a week when they book, use Extras under Pricing.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={f.dollies} onChange={(e) => set("dollies")(e.target.checked)} className="h-4 w-4 accent-yellow-400" /> I hand out dollies
            </label>
            {f.dollies && <Money labelText="Missing or damaged dolly" value={f.dolly} onChange={set("dolly")} />}
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={f.blankets} onChange={(e) => set("blankets")(e.target.checked)} className="h-4 w-4 accent-yellow-400" /> I hand out moving blankets
            </label>
            {f.blankets && <Money labelText="Missing or damaged blanket" value={f.blanket} onChange={set("blanket")} />}
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">Cancelling and returns</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num labelText="Full refund if cancelled" value={f.fullHours} onChange={set("fullHours")} suffix="hrs+ ahead" />
          <Num labelText="Later than that, refund" value={f.partialPct} onChange={set("partialPct")} suffix="%" />
          <Num labelText="Free reschedule up to" value={f.reschedule} onChange={set("reschedule")} suffix="hrs ahead" />
          <Num labelText="Time to return missing totes" value={f.grace} onChange={set("grace")} suffix="days" />
        </div>
        <p className="mt-2 text-xs text-slate-500">Cancelling on the delivery day is never refunded.</p>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save agreement
        </button>
        <a href={agreementUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-yellow-400 hover:underline sm:hidden">
          Read it
        </a>
        {msg && (
          <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
      <p className="text-xs text-slate-500">This is a template, not legal advice. Have a local attorney look it over for your state.</p>
    </form>
  );
}
