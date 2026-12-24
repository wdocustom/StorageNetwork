"use client";

// Below the booking form: the questions people ask before they book, and
// a short form to ask their own. The form emails the business directly.

import { useState } from "react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { sendToteMessage } from "@/app/actions/tote-business";
import type { Faq } from "@/lib/tote-storefront-info";

const field =
  "w-full rounded-[var(--r-in)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8593A6] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";
const label = "mb-1.5 block text-sm font-bold";

export default function StorefrontHelp({ slug, faqs, businessName, canMessage }: { slug: string; faqs: Faq[]; businessName: string; canMessage: boolean }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", body: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  if (faqs.length === 0 && !canMessage) return null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await sendToteMessage({ slug, ...f }).catch(() => ({ ok: false as const, error: "Couldn't send. Please try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSent(true);
  };

  return (
    <section className="mx-auto max-w-6xl px-4 pb-12" aria-labelledby="questions">
      <h2 id="questions" className="text-[28px] leading-tight font-[number:var(--display-w)] [font-family:var(--display)] sm:text-[36px]">
        Questions
      </h2>
      <div className={`mt-5 grid gap-8 ${faqs.length && canMessage ? "lg:grid-cols-[1fr_380px] lg:items-start" : ""}`}>
        {faqs.length > 0 && (
          <div className="divide-y divide-[var(--line)] rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]">
            {faqs.map((q) => (
              <details key={q.q} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-4 text-lg font-extrabold leading-snug focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[var(--deep)] [&::-webkit-details-marker]:hidden">
                  <span className="flex-1">{q.q}</span>
                  <ChevronDown className="h-5 w-5 shrink-0 text-[#56657B] transition group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
                </summary>
                <p className="whitespace-pre-line px-5 pb-5 text-[17px] leading-relaxed text-[#3F5068]">{q.a}</p>
              </details>
            ))}
          </div>
        )}

        {canMessage && (
          <div className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6" id="contact">
            {sent ? (
              <div className="py-6 text-center" role="status">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                  <Check className="h-6 w-6" aria-hidden />
                </span>
                <p className="mt-3 text-xl font-extrabold">Sent</p>
                <p className="mt-1 text-[#3F5068]">{businessName} will reply to {f.email}.</p>
              </div>
            ) : (
              <form onSubmit={send} className="space-y-4">
                <div>
                  <p className="text-xl font-extrabold">Ask {businessName}</p>
                  <p className="text-[#3F5068]">They reply by email.</p>
                </div>
                <label className="block">
                  <span className={label}>Your question</span>
                  <textarea className={field} rows={3} required maxLength={2000} value={f.body} onChange={set("body")} />
                </label>
                <label className="block">
                  <span className={label}>Name</span>
                  <input className={field} required maxLength={80} value={f.name} onChange={set("name")} autoComplete="name" />
                </label>
                <label className="block">
                  <span className={label}>Email</span>
                  <input className={field} type="email" required value={f.email} onChange={set("email")} autoComplete="email" />
                </label>
                <label className="block">
                  <span className={label}>
                    Phone <span className="font-normal text-[#56657B]">(optional)</span>
                  </span>
                  <input className={field} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" />
                </label>
                {/* Left empty by people; bots fill it in */}
                <input type="text" name="website" value={f.website} onChange={set("website")} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
                {error && (
                  <p className="rounded-[var(--r-in)] bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white transition hover:bg-[#1C2B40] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-5 w-5 animate-spin" />} Send question
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
