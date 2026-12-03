"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, FileText, Loader2 } from "lucide-react";
import { confirmToteBookingPayment, requestToteBooking, type ToteBusinessPackage } from "@/app/actions/tote-business";
import { formatCents } from "@/lib/tote-business";
import { IDLE_LID, ToteGrid } from "@/components/totes/ToteArt";
import AgreementView from "@/components/totes/AgreementView";
import { validSignature, type AgreementDoc } from "@/lib/tote-agreement";

const field =
  "w-full rounded-xl border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8593A6] focus:border-[#0E1A2B] focus:ring-2 focus:ring-[#0E1A2B]/15";
const label = "mb-1.5 block text-sm font-bold";
const h2 = "text-2xl font-extrabold tracking-tight";

/** 7 → "1 week", 14 → "2 weeks", otherwise days. */
function span(days: number) {
  return days % 7 === 0 ? `${days / 7} ${days === 7 ? "week" : "weeks"}` : `${days} days`;
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}
const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export default function StorefrontBooking({
  slug,
  packages,
  minNoticeDays,
  servesZips,
  businessName,
  paysOnline,
  lid,
  agreement,
}: {
  slug: string;
  packages: ToteBusinessPackage[];
  minNoticeDays: number;
  servesZips: boolean;
  businessName: string;
  paysOnline: boolean;
  /** Lid color: the business's brand */
  lid: string;
  /** The rental agreement they sign to book */
  agreement: AgreementDoc;
}) {
  const [pkgId, setPkgId] = useState(packages[0].id);
  const pkg = packages.find((p) => p.id === pkgId) ?? packages[0];
  const [days, setDays] = useState(pkg.pricing_tiers[0]?.duration_days ?? 7);
  const tier = pkg.pricing_tiers.find((t) => t.duration_days === days) ?? pkg.pricing_tiers[0];
  const earliest = useMemo(() => addDays(isoDate(new Date()), minNoticeDays), [minNoticeDays]);
  const [form, setForm] = useState({ date: "", name: "", email: "", phone: "", address: "", zip: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ pickup: string; delivery: string; totes: number; paid: boolean } | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [agree, setAgree] = useState(false);
  const [signature, setSignature] = useState("");
  // The full agreement sits next to the storefront: /agreement on the
  // business's subdomain, /t/<slug>/agreement on the main site.
  const [agreementHref, setAgreementHref] = useState("agreement");
  useEffect(() => setAgreementHref(`${window.location.pathname.replace(/\/$/, "")}/agreement`), []);

  // Back from Stripe: ?paid=<session> (record it) or ?unpaid=1 (they backed out).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const session = q.get("paid");
    const clean = () => window.history.replaceState(null, "", window.location.pathname);
    if (session) {
      setBusy(true);
      confirmToteBookingPayment(slug, session)
        .then((r) => {
          if ((r.status === "paid" || r.status === "pending") && r.deliveryDate && r.pickupDate) {
            setDone({ pickup: r.pickupDate, delivery: r.deliveryDate, totes: r.totes ?? 0, paid: r.status === "paid" });
          } else setReturnNote("We couldn't find that payment. If you were charged, contact us and we'll sort it out.");
        })
        .catch(() => setReturnNote("We couldn't check your payment. If you were charged, contact us and we'll sort it out."))
        .finally(() => {
          setBusy(false);
          clean();
        });
    } else if (q.get("unpaid")) {
      setReturnNote("Payment wasn't completed, so your booking wasn't placed. You can try again below.");
      clean();
    }
  }, [slug]);

  const pick = (p: ToteBusinessPackage) => {
    setPkgId(p.id);
    if (!p.pricing_tiers.some((t) => t.duration_days === days)) setDays(p.pricing_tiers[0]?.duration_days ?? 7);
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agree) return setError("Read and agree to the rental agreement to book.");
    if (!validSignature(signature)) return setError("Type your full name to sign the rental agreement.");
    setBusy(true);
    setError("");
    const res = await requestToteBooking({
      slug,
      packageId: pkg.id,
      durationDays: tier.duration_days,
      name: form.name,
      email: form.email,
      phone: form.phone,
      address: form.address,
      zip: form.zip,
      deliveryDate: form.date,
      notes: form.notes,
      agree,
      signature,
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (res.ok && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return;
    }
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setDone({ pickup: res.pickupDate, delivery: form.date, totes: pkg.tote_count, paid: false });
  };

  if (done) {
    return (
      <section className="mx-auto max-w-xl rounded-3xl bg-white p-6 text-center ring-1 ring-[#DCE2EA] sm:p-10" role="status">
        <ToteGrid count={done.totes} lid={lid} className="mx-auto w-full max-w-[260px]" />
        <h2 className="mt-6 text-3xl font-extrabold tracking-tight">{done.paid ? "You're booked and paid" : "Request sent"}</h2>
        <p className="mx-auto mt-3 max-w-md text-lg leading-relaxed text-[#3F5068]">
          {done.paid ? "" : `${businessName} will confirm your dates. `}
          {done.totes} totes arrive {nice(done.delivery)} and are picked up {nice(done.pickup)}. We emailed you a copy.
        </p>
      </section>
    );
  }

  const summary = `${pkg.tote_count} totes, ${span(tier.duration_days)}`;
  const action = paysOnline ? `Sign and pay ${formatCents(tier.price_cents)}` : "Sign and request booking";
  const fine = paysOnline
    ? `Secure card payment. If ${businessName} can't take your dates, you're refunded in full.`
    : `No payment now. ${businessName} confirms your dates and how to pay.`;
  const button = (extra: string) => (
    <button
      type="submit"
      form="booking"
      disabled={busy}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-xl px-6 text-lg font-extrabold ring-1 ring-black/10 transition hover:brightness-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30 disabled:opacity-60 ${extra}`}
      style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
    >
      {busy && <Loader2 className="h-5 w-5 animate-spin" />}
      {action}
    </button>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_340px] lg:items-start">
      <form id="booking" onSubmit={submit} className="min-w-0 space-y-10">
        {returnNote && (
          <p className="rounded-2xl bg-amber-50 p-4 font-semibold text-amber-900 ring-1 ring-amber-200" role="status">
            {returnNote}
          </p>
        )}

        <section aria-labelledby="pick-totes">
          <h2 id="pick-totes" className={h2}>
            How many totes?
          </h2>
          <div className="mt-4 space-y-3" role="radiogroup" aria-labelledby="pick-totes">
            {packages.map((p) => {
              const on = p.id === pkg.id;
              const from = Math.min(...p.pricing_tiers.map((t) => t.price_cents));
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  key={p.id}
                  onClick={() => pick(p)}
                  className={`grid w-full gap-4 rounded-2xl bg-white p-4 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/25 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5 ${
                    on ? "ring-2 ring-[#0E1A2B]" : "ring-1 ring-[#DCE2EA] hover:ring-[#8593A6]"
                  }`}
                >
                  <span className="flex items-start gap-3">
                    <span
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0E1A2B]" : "border-[#B4BFCD]"}`}
                      aria-hidden
                    >
                      {on && <span className="h-2.5 w-2.5 rounded-full bg-[#0E1A2B]" />}
                    </span>
                    <span>
                      <span className="block text-xl font-extrabold">{p.name}</span>
                      <span className="block text-[#3F5068]">
                        {p.tote_count} totes{p.description ? `, ${p.description.charAt(0).toLowerCase()}${p.description.slice(1)}` : ""}
                      </span>
                      <span className="mt-1 block font-bold">from {formatCents(from)}</span>
                    </span>
                  </span>
                  <ToteGrid count={p.tote_count} lid={on ? lid : IDLE_LID} className="w-full max-w-[230px] sm:w-[230px]" />
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="when">
          <h2 id="when" className={h2}>
            For how long, starting when?
          </h2>
          <div className="mt-4 inline-flex rounded-xl bg-white p-1 ring-1 ring-[#DCE2EA]" role="radiogroup" aria-labelledby="when">
            {pkg.pricing_tiers.map((t) => {
              const on = t.duration_days === tier.duration_days;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  key={t.duration_days}
                  onClick={() => setDays(t.duration_days)}
                  className={`min-h-12 rounded-lg px-4 text-left leading-tight transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/25 sm:px-5 ${
                    on ? "bg-[#0E1A2B] text-white" : "text-[#0E1A2B] hover:bg-[#F2F4F7]"
                  }`}
                >
                  <span className="block font-extrabold">{span(t.duration_days)}</span>
                  <span className={`block text-sm ${on ? "text-[#C3CEDD]" : "text-[#56657B]"}`}>{formatCents(t.price_cents)}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-2">
            <label className="block w-full max-w-[16rem]">
              <span className={label}>Delivery date</span>
              <input type="date" required min={earliest} value={form.date} onChange={set("date")} className={field} />
            </label>
            <p className="pb-3 text-[#3F5068]">
              {form.date ? (
                <>
                  Picked up <strong className="text-[#0E1A2B]">{nice(addDays(form.date, tier.duration_days))}</strong>
                </>
              ) : (
                `Earliest delivery ${nice(earliest)}`
              )}
            </p>
          </div>
        </section>

        <section aria-labelledby="where">
          <h2 id="where" className={h2}>
            Where should we bring them?
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label>
              <span className={label}>Name</span>
              <input className={field} required value={form.name} onChange={set("name")} autoComplete="name" />
            </label>
            <label>
              <span className={label}>Email</span>
              <input className={field} type="email" required value={form.email} onChange={set("email")} autoComplete="email" />
            </label>
            <label className="sm:col-span-2">
              <span className={label}>Street address and unit</span>
              <input className={field} required value={form.address} onChange={set("address")} autoComplete="street-address" />
            </label>
            <label>
              <span className={label}>ZIP code</span>
              <input className={field} inputMode="numeric" required maxLength={5} value={form.zip} onChange={set("zip")} autoComplete="postal-code" />
            </label>
            <label>
              <span className={label}>
                Phone <span className="font-normal text-[#56657B]">(optional)</span>
              </span>
              <input className={field} type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" />
            </label>
            <label className="sm:col-span-2">
              <span className={label}>
                Anything we should know? <span className="font-normal text-[#56657B]">(optional)</span>
              </span>
              <textarea className={field} rows={2} placeholder="Gate code, stairs, where to leave them" value={form.notes} onChange={set("notes")} />
            </label>
          </div>
          {servesZips && <p className="mt-3 text-[#56657B]">If your ZIP is outside our delivery area, we&apos;ll tell you before you book.</p>}
        </section>

        <section aria-labelledby="sign">
          <h2 id="sign" className={h2}>
            Sign the rental agreement
          </h2>
          <p className="mt-1 text-[#3F5068]">What you can expect from {businessName}, and what&apos;s expected of you. It takes a minute to read.</p>
          <div
            className="mt-4 max-h-72 overflow-y-auto rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/25"
            tabIndex={0}
            role="region"
            aria-label="Rental agreement"
          >
            <AgreementView doc={agreement} compact />
          </div>
          <a href={agreementHref} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
            <FileText className="h-4 w-4" aria-hidden /> Open the full agreement <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-[#DCE2EA]">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0E1A2B]" required />
            <span className="font-semibold">I&apos;ve read and agree to the {agreement.title.replace(/ Rental Agreement$/, "")} rental agreement.</span>
          </label>
          <label className="mt-4 block max-w-md">
            <span className={label}>Type your full name to sign</span>
            <input
              className={`${field} text-xl italic`}
              style={{ fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive" }}
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder={form.name || "Your full name"}
              autoComplete="off"
              maxLength={120}
              required
            />
          </label>
          <p className="mt-2 text-sm text-[#56657B]">Signing here counts the same as signing on paper. You&apos;ll get a copy with your booking.</p>

          <p className="mt-4 text-[#56657B] lg:hidden">{fine}</p>
          {error && (
            <p className="mt-4 rounded-xl bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200 lg:hidden" role="alert">
              {error}
            </p>
          )}
        </section>
      </form>

      {/* Desktop: the order, always in view */}
      <aside className="sticky top-6 hidden rounded-3xl bg-white p-6 ring-1 ring-[#DCE2EA] lg:block" aria-label="Your booking">
        <ToteGrid count={pkg.tote_count} lid={lid} className="w-full" />
        <p className="mt-5 text-lg font-extrabold">{pkg.name}</p>
        <p className="text-[#3F5068]">
          {pkg.tote_count} totes for {span(tier.duration_days)}
        </p>
        {form.date && (
          <p className="mt-2 text-[#3F5068]">
            {nice(form.date)} to {nice(addDays(form.date, tier.duration_days))}
          </p>
        )}
        <p className="mt-4 border-t border-[#DCE2EA] pt-4 text-[40px] font-extrabold leading-none tabular-nums">{formatCents(tier.price_cents)}</p>
        {button("mt-5 w-full")}
        <p className="mt-3 text-sm leading-relaxed text-[#56657B]">{fine}</p>
        {error && (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 ring-1 ring-red-200" role="alert">
            {error}
          </p>
        )}
      </aside>

      {/* Phones: price and button pinned to the bottom */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#DCE2EA] bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-[#56657B]">{summary}</p>
            <p className="text-2xl font-extrabold leading-tight tabular-nums">{formatCents(tier.price_cents)}</p>
          </div>
          {button("shrink-0 px-5 text-base")}
        </div>
      </div>
    </div>
  );
}
