"use client";

// Settings: what's on the booking site besides booking. Social and
// Google review links, and the FAQ (their own questions, plus ones we
// answer from their rental terms).

import { useState } from "react";
import { HelpCircle, Loader2, Plus, Trash2 } from "lucide-react";
import { saveMyStorefrontInfo, type ToteBusiness } from "@/app/actions/tote-business";
import { resolveTerms } from "@/lib/tote-agreement";
import { FAQ_LIMITS, defaultFaqs, type Faq } from "@/lib/tote-storefront-info";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-yellow-400";
const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";

export default function StorefrontInfoCard({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const [links, setLinks] = useState({ instagram: biz.instagram_url ?? "", facebook: biz.facebook_url ?? "", google: biz.google_url ?? "" });
  const [faqs, setFaqs] = useState<Faq[]>(biz.faqs ?? []);
  const [defaults, setDefaults] = useState(biz.faq_defaults !== false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ours = defaultFaqs(resolveTerms(biz.agreement_terms), {
    minNoticeDays: biz.min_notice_days,
    servesZips: (biz.service_zips ?? []).length > 0,
    paysOnline: biz.payments_enabled,
  });
  const edit = (i: number, patch: Partial<Faq>) => setFaqs((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await saveMyStorefrontInfo({ ...links, faqs, faqDefaults: defaults }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setBiz(res.business);
    setLinks({ instagram: res.business.instagram_url ?? "", facebook: res.business.facebook_url ?? "", google: res.business.google_url ?? "" });
    setFaqs(res.business.faqs ?? []);
    setMsg({ ok: true, text: "Saved. It's on your booking site now." });
  };

  return (
    <form onSubmit={save} className={`${card} space-y-5`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <HelpCircle className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-extrabold">Links and questions</h2>
          <p className="text-sm text-slate-400">Shown under your booking form, with a contact form that emails you.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label>
          <span className={label}>Instagram</span>
          <input className={input} value={links.instagram} onChange={(e) => setLinks({ ...links, instagram: e.target.value })} placeholder="@yourtotes" />
        </label>
        <label>
          <span className={label}>Facebook</span>
          <input className={input} value={links.facebook} onChange={(e) => setLinks({ ...links, facebook: e.target.value })} placeholder="facebook.com/yourtotes" />
        </label>
        <label>
          <span className={label}>Google reviews link</span>
          <input id="google-reviews-link" className={input} value={links.google} onChange={(e) => setLinks({ ...links, google: e.target.value })} placeholder="g.page/r/…" />
        </label>
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-bold">Your questions</legend>
        {faqs.map((f, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-slate-950/50 p-3">
            <div className="flex items-center gap-2">
              <input className={`${input} font-semibold`} value={f.q} onChange={(e) => edit(i, { q: e.target.value })} placeholder="Do you sell packing supplies?" maxLength={FAQ_LIMITS.q} aria-label={`Question ${i + 1}`} />
              <button type="button" onClick={() => setFaqs((l) => l.filter((_, j) => j !== i))} className="p-2 text-slate-500 hover:text-red-400" aria-label={`Remove question ${i + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <textarea className={input} rows={2} value={f.a} onChange={(e) => edit(i, { a: e.target.value })} placeholder="Your answer" maxLength={FAQ_LIMITS.a} aria-label={`Answer ${i + 1}`} />
          </div>
        ))}
        {faqs.length < FAQ_LIMITS.max && (
          <button type="button" onClick={() => setFaqs((l) => [...l, { q: "", a: "" }])} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold hover:bg-slate-700">
            <Plus className="h-4 w-4" /> Add a question
          </button>
        )}
      </fieldset>

      <div className="rounded-xl bg-slate-950/50 p-3">
        <label className="flex cursor-pointer items-start gap-2 text-sm font-semibold">
          <input type="checkbox" checked={defaults} onChange={(e) => setDefaults(e.target.checked)} className="mt-0.5 h-4 w-4 accent-yellow-400" />
          <span>
            Also answer the usual questions for me
            <span className="block font-normal text-slate-400">Answered from your rental agreement, so they always match it.</span>
          </span>
        </label>
        {defaults && (
          <ul className="mt-2 space-y-1 pl-6 text-sm text-slate-400">
            {ours.map((q) => (
              <li key={q.q}>{q.q}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
        {msg && (
          <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
    </form>
  );
}
