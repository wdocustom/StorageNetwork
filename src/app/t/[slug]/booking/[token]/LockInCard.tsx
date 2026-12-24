"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CreditCard, FileText, Loader2, Lock } from "lucide-react";
import { signToteAgreement, type CustomerBooking } from "@/app/actions/tote-reviews";
import { confirmToteBookingPayment, startToteBookingPayment } from "@/app/actions/tote-business";
import { formatCents } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// "Lock in your booking": the top of the customer's booking page when the
// business approved their request, or booked them by phone. Sign the
// rental agreement (if they haven't), then pay by card, in two taps.
// ═══════════════════════════════════════════════════════════════════════════

const input =
  "w-full rounded-[var(--r-in)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8593A6] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";

export default function LockInCard({ data, token }: { data: CustomerBooking; token: string }) {
  const { business: biz, booking: b } = data;
  const router = useRouter();
  const [signed, setSigned] = useState(!b.needs_signature);
  const [name, setName] = useState(b.customer_name);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<"sign" | "pay" | "check" | null>(null);
  const [error, setError] = useState("");
  const [paid, setPaid] = useState(false);

  // Back from the payment page: ?paid=<session>
  useEffect(() => {
    const session = new URLSearchParams(window.location.search).get("paid");
    if (!session) return;
    setBusy("check");
    confirmToteBookingPayment(biz.slug, session)
      .then((r) => {
        if (r.status === "paid") {
          setPaid(true);
          router.refresh();
        } else if (r.status === "pending") setError("Your payment is still processing. This page updates once it lands.");
        else setError("We couldn't find that payment. If you were charged, contact us and we'll sort it out.");
      })
      .catch(() => setError("We couldn't check your payment. Refresh in a moment."))
      .finally(() => {
        setBusy(null);
        window.history.replaceState(null, "", window.location.pathname);
      });
  }, [biz.slug, router]);

  if (paid) {
    return (
      <section className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6" role="status">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
            <Check className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-xl font-extrabold">Paid. You&apos;re all set.</p>
            <p className="text-[#3F5068]">We emailed your receipt. {biz.name} will see you on drop-off day.</p>
          </div>
        </div>
      </section>
    );
  }
  if (!b.needs_signature && !b.pay_due) return null;

  const sign = async () => {
    setBusy("sign");
    setError("");
    const r = await signToteAgreement(biz.slug, token, name, agree).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setSigned(true);
    if (!b.pay_due) router.refresh();
  };
  const pay = async () => {
    setBusy("pay");
    setError("");
    const r = await startToteBookingPayment(biz.slug, token).catch(() => ({ ok: false as const, error: "We couldn't open payment. Please try again." }));
    if (!r.ok) {
      setBusy(null);
      return setError(r.error);
    }
    window.location.href = r.url;
  };

  const steps = [...(b.needs_signature ? (["sign"] as const) : []), ...(b.pay_due ? (["pay"] as const) : [])];
  const current = !signed ? "sign" : "pay";

  return (
    <section className="overflow-hidden rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]" aria-labelledby="lock-in">
      <div className="px-5 pb-6 pt-6 sm:px-7" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
        <p className="text-sm font-extrabold uppercase tracking-wider opacity-80">{steps.length > 1 ? `${steps.length} quick steps` : "One quick step"}</p>
        <h2 id="lock-in" className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight sm:text-[32px]">
          Lock in your totes
        </h2>
        <p className="mt-1 text-lg opacity-90">
          {b.tote_count} totes, {b.package_name}
          {b.pay_due ? ` · ${formatCents(b.price_cents)}` : ""}
        </p>
      </div>

      <ol className="divide-y divide-[var(--line)]">
        {steps.map((s, i) => {
          const done = s === "sign" ? signed : false;
          const active = s === current && !done;
          return (
            <li key={s} className="px-5 py-5 sm:px-7">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${done || active ? "" : "bg-[#E6EAF0] text-[#56657B]"}`}
                  style={done || active ? { background: "#0E1A2B", color: "#fff" } : undefined}
                  aria-hidden
                >
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <p className={`text-lg font-extrabold ${!active && !done ? "text-[#8593A6]" : ""}`}>
                  {s === "sign" ? (done ? "Rental agreement signed" : "Sign the rental agreement") : `Pay ${formatCents(b.price_cents)}`}
                </p>
              </div>

              {s === "sign" && active && (
                <div className="mt-4 space-y-3 sm:pl-11">
                  <a href="../agreement" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
                    <FileText className="h-4 w-4" aria-hidden /> Read the rental agreement
                  </a>
                  <label className="block">
                    <span className="mb-1 block text-sm font-bold text-[#3F5068]">Type your full name to sign</span>
                    <input className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 text-[15px]">
                    <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--deep)]" />
                    <span>I agree to {biz.name}&apos;s rental agreement. My typed name is my signature.</span>
                  </label>
                  <button
                    type="button"
                    onClick={sign}
                    disabled={!!busy}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white hover:brightness-125 disabled:opacity-60 sm:w-auto"
                  >
                    {busy === "sign" && <Loader2 className="h-5 w-5 animate-spin" />} Sign{b.pay_due ? " and continue" : ""}
                  </button>
                </div>
              )}

              {s === "pay" && active && (
                <div className="mt-4 sm:pl-11">
                  <button
                    type="button"
                    onClick={pay}
                    disabled={!!busy}
                    className="flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] px-6 text-lg font-extrabold ring-1 ring-black/10 transition hover:brightness-95 disabled:opacity-60"
                    style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
                  >
                    {busy === "pay" || busy === "check" ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" aria-hidden />}
                    {busy === "check" ? "Checking your payment…" : `Pay ${formatCents(b.price_cents)} securely`}
                  </button>
                  <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-[#56657B]">
                    <Lock className="h-3.5 w-3.5" aria-hidden /> Card checkout by Stripe. Paid straight to {biz.name}.
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {error && (
        <p className="mx-5 mb-5 rounded-[var(--r-in)] bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200 sm:mx-7" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
