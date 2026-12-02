"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { confirmToteBookingPayment, requestToteBooking, type ToteBusinessPackage } from "@/app/actions/tote-business";
import { formatCents } from "@/lib/tote-business";

const field =
  "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-slate-900 outline-none placeholder:text-stone-400 focus:border-slate-900";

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
}: {
  slug: string;
  packages: ToteBusinessPackage[];
  minNoticeDays: number;
  servesZips: boolean;
  businessName: string;
  paysOnline: boolean;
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
      <section className="mt-10 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200" role="status">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
          <Check className="h-6 w-6" />
        </div>
        <h2 className="mt-3 text-2xl font-black">{done.paid ? "You're booked and paid" : "Request sent"}</h2>
        <p className="mx-auto mt-2 max-w-md text-stone-600">
          {businessName} will confirm your {done.totes} totes for {nice(done.delivery)}, with pickup {nice(done.pickup)}. We emailed you a copy.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="mt-10 space-y-8">
      {returnNote && (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900 ring-1 ring-amber-200" role="status">
          {returnNote}
        </p>
      )}
      <section>
        <h2 className="mb-3 text-xl font-extrabold">1. Pick a package</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {packages.map((p) => {
            const on = p.id === pkg.id;
            const from = Math.min(...p.pricing_tiers.map((t) => t.price_cents));
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => pick(p)}
                aria-pressed={on}
                className={`rounded-2xl bg-white p-4 text-left shadow-sm transition ${on ? "ring-[3px]" : "ring-1 ring-stone-200 hover:ring-stone-400"}`}
                style={on ? { ["--tw-ring-color" as string]: "var(--brand)" } : undefined}
              >
                <p className="text-lg font-extrabold">{p.name}</p>
                <p className="text-sm text-stone-500">{p.tote_count} totes</p>
                {p.description && <p className="mt-1 text-sm text-stone-600">{p.description}</p>}
                <p className="mt-3 font-bold">from {formatCents(from)}</p>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-extrabold">2. How long, and when?</h2>
        <div className="flex flex-wrap gap-2">
          {pkg.pricing_tiers.map((t) => {
            const on = t.duration_days === tier.duration_days;
            return (
              <button
                type="button"
                key={t.duration_days}
                onClick={() => setDays(t.duration_days)}
                aria-pressed={on}
                className={`min-h-12 rounded-xl px-4 font-bold ${on ? "" : "bg-white text-slate-800 ring-1 ring-stone-300"}`}
                style={on ? { background: "var(--brand)", color: "var(--brand-ink)" } : undefined}
              >
                {t.duration_days} days · {formatCents(t.price_cents)}
              </button>
            );
          })}
        </div>
        <label className="mt-4 block max-w-xs">
          <span className="mb-1 block text-sm font-semibold text-stone-700">Delivery date</span>
          <input type="date" required min={earliest} value={form.date} onChange={set("date")} className={field} />
        </label>
        {form.date && (
          <p className="mt-2 text-sm text-stone-600">
            Pickup {nice(addDays(form.date, tier.duration_days))}
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-extrabold">3. Where to deliver</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={field} placeholder="Your name" aria-label="Your name" required value={form.name} onChange={set("name")} autoComplete="name" />
          <input className={field} type="email" placeholder="Email" aria-label="Email" required value={form.email} onChange={set("email")} autoComplete="email" />
          <input className={field} type="tel" placeholder="Phone (optional)" aria-label="Phone" value={form.phone} onChange={set("phone")} autoComplete="tel" />
          <input
            className={field}
            inputMode="numeric"
            placeholder="ZIP code"
            aria-label="ZIP code"
            required
            maxLength={5}
            value={form.zip}
            onChange={set("zip")}
            autoComplete="postal-code"
          />
          <input
            className={`${field} sm:col-span-2`}
            placeholder="Street address, unit"
            aria-label="Delivery address"
            required
            value={form.address}
            onChange={set("address")}
            autoComplete="street-address"
          />
          <textarea
            className={`${field} sm:col-span-2`}
            rows={2}
            placeholder="Anything we should know? (gate code, stairs…)"
            aria-label="Notes"
            value={form.notes}
            onChange={set("notes")}
          />
        </div>
        {servesZips && <p className="mt-2 text-sm text-stone-500">We&apos;ll let you know right away if your ZIP is outside our delivery area.</p>}
      </section>

      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
        <div className="flex-1">
          <p className="text-sm text-stone-500">
            {pkg.name} · {pkg.tote_count} totes · {tier.duration_days} days
          </p>
          <p className="text-2xl font-black">{formatCents(tier.price_cents)}</p>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="flex min-h-12 items-center gap-2 rounded-xl px-6 text-lg font-extrabold disabled:opacity-60"
          style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />}
          {paysOnline ? `Book and pay ${formatCents(tier.price_cents)}` : "Request booking"}
        </button>
        <p className="w-full text-sm text-stone-500">
          {paysOnline
            ? `Secure card payment. If ${businessName} can't take your dates, you're refunded in full.`
            : `No payment now. ${businessName} confirms your dates and how to pay.`}
        </p>
        {error && (
          <p className="w-full text-sm font-semibold text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
