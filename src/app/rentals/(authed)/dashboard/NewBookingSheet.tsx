"use client";

// ═══════════════════════════════════════════════════════════════════════════
// "New booking": the owner books a customer on the phone. The same booking
// a customer makes on the site, condensed to one screen: who, what, when
// (with what fits shown day by day, so they can answer right away), and
// where. We email the customer a link to sign and pay. Short on totes is a
// warning, never a block: the owner can always add more.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, Mail, X } from "lucide-react";
import { createOwnerBooking, type ToteBusinessBooking, type ToteBusinessPackage, type ToteDailyUse } from "@/app/actions/tote-business";
import { addDays } from "@/lib/tote-move-details";
import { formatCents } from "@/lib/tote-business";

const field =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";
const chip = (on: boolean) =>
  `rounded-lg px-3 py-2 text-sm font-bold transition ${on ? "bg-yellow-400 text-slate-950" : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"}`;

const WD = ["S", "M", "T", "W", "T", "F", "S"];
const monthOf = (d: string) => d.slice(0, 7);
const monthLabel = (ym: string) => new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const shiftMonth = (ym: string, n: number) => {
  const d = new Date(`${ym}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** For a rental of `need` totes (or dollies) from `from` to `to`: the fewest free on any of its days, and the days it's short. */
export function fitFor(use: ToteDailyUse | null, need: number, from: string, to: string, of: "totes" | "dollies" = "totes"): { tracked: boolean; free: number; shortDays: string[] } {
  const capacity = of === "totes" ? use?.capacity : use?.dollyCapacity;
  if (!use || capacity === null || capacity === undefined) return { tracked: false, free: 0, shortDays: [] };
  const byDay = new Map(use.days.map((d) => [d.day, d[of]]));
  let free = Infinity;
  const shortDays: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const left = capacity - (byDay.get(d) ?? 0);
    free = Math.min(free, left);
    if (left < need) shortDays.push(d);
  }
  return { tracked: true, free: Number.isFinite(free) ? Math.max(free, 0) : capacity, shortDays };
}

/** "Dec 20–22" / "Dec 20" for a run of days */
export function dayRun(days: string[]): string {
  if (!days.length) return "";
  const a = days[0];
  const b = days[days.length - 1];
  return a === b ? short(a) : monthOf(a) === monthOf(b) ? `${short(a)}–${Number(b.slice(8))}` : `${short(a)} – ${short(b)}`;
}

export default function NewBookingSheet({
  packages,
  timeWindows,
  paysOnline,
  use,
  onClose,
  onBooked,
}: {
  packages: ToteBusinessPackage[];
  timeWindows: string[];
  /** Card payments on: the customer pays from the emailed link */
  paysOnline: boolean;
  use: ToteDailyUse | null;
  onClose: () => void;
  onBooked: (b: ToteBusinessBooking, payLink: boolean) => void;
}) {
  const active = packages.filter((p) => p.active && p.pricing_tiers.length);
  const [pkgId, setPkgId] = useState(active.find((p) => p.featured)?.id ?? active[0]?.id ?? "");
  const pkg = active.find((p) => p.id === pkgId) ?? active[0];
  const [days, setDays] = useState(pkg?.pricing_tiers[0]?.duration_days ?? 7);
  const tier = pkg?.pricing_tiers.find((t) => t.duration_days === days) ?? pkg?.pricing_tiers[0];
  const [today, setToday] = useState("");
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), []);
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");
  useEffect(() => {
    if (today && !month) setMonth(monthOf(today));
  }, [today, month]);
  const [f, setF] = useState({ name: "", phone: "", email: "", address: "", zip: "", pickupAddress: "", pickupZip: "", notes: "", deliveryWindow: "", pickupWindow: "" });
  const [elsewhere, setElsewhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Esc closes; the page behind doesn't scroll
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [busy, onClose]);

  const totes = pkg?.tote_count ?? 0;
  const len = tier?.duration_days ?? days;
  const pickup = date ? addDays(date, len) : "";
  const fit = date ? fitFor(use, totes, date, pickup) : null;
  const dollies = pkg?.dolly_count ?? 0;
  const dollyFit = date && dollies ? fitFor(use, dollies, date, pickup, "dollies") : null;
  const dollyShort = dollyFit?.shortDays.length ? dollies - dollyFit.free : 0;

  const cells = useMemo(() => {
    if (!month) return [];
    const start = `${month}-01`;
    const lead = new Date(`${start}T12:00:00Z`).getUTCDay();
    const out: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = start; monthOf(d) === month; d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);

  const first = f.name.trim().split(" ")[0] || "the customer";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkg || !tier) return setError("Add a package in Pricing first.");
    if (!date) return setError("Pick the drop-off day.");
    setBusy(true);
    setError("");
    const res = await createOwnerBooking({
      packageId: pkg.id,
      durationDays: tier.duration_days,
      deliveryDate: date,
      name: f.name,
      email: f.email,
      phone: f.phone,
      address: f.address,
      zip: f.zip,
      pickupAddress: elsewhere ? f.pickupAddress : "",
      pickupZip: elsewhere ? f.pickupZip : "",
      deliveryWindow: f.deliveryWindow,
      pickupWindow: f.pickupWindow,
      notes: f.notes,
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onBooked(res.booking, res.payLink);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="new-booking">
      <div className="absolute inset-0" onClick={() => !busy && onClose()} aria-hidden />
      <form
        onSubmit={submit}
        className="relative flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-slate-950 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="new-booking" className="text-xl font-black">
              New booking
            </h2>
            <p className="text-xs text-slate-400">Booking someone on the phone? Fill it in, and we email them a link to sign{paysOnline ? " and pay" : ""}.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Who */}
          <section className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={label}>Customer name</span>
              <input className={field} value={f.name} onChange={set("name")} required autoComplete="off" placeholder="Jordan Smith" />
            </label>
            <label>
              <span className={label}>Phone</span>
              <input className={field} type="tel" value={f.phone} onChange={set("phone")} autoComplete="off" placeholder="(402) 555-0100" />
            </label>
            <label>
              <span className={label}>Email</span>
              <input className={field} type="email" value={f.email} onChange={set("email")} required autoComplete="off" placeholder="For the link to sign and pay" />
            </label>
          </section>

          {/* What */}
          <section>
            <span className={label}>Package</span>
            {active.length ? (
              <div className="flex flex-wrap gap-2">
                {active.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPkgId(p.id);
                      if (!p.pricing_tiers.some((t) => t.duration_days === days)) setDays(p.pricing_tiers[0]?.duration_days ?? 7);
                    }}
                    className={chip(p.id === pkg?.id)}
                  >
                    {p.name} · {p.tote_count}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-amber-300">Add a package in Pricing first.</p>
            )}
            {pkg && pkg.pricing_tiers.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {pkg.pricing_tiers.map((t) => (
                  <button key={t.duration_days} type="button" onClick={() => setDays(t.duration_days)} className={chip(t.duration_days === tier?.duration_days)}>
                    {t.duration_days % 7 === 0 ? `${t.duration_days / 7} wk` : `${t.duration_days} days`} · {formatCents(t.price_cents)}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* When, and what fits */}
          <section>
            <span className={label}>Drop-off day</span>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setMonth(shiftMonth(month, -1))}
                  disabled={!today || month <= monthOf(today)}
                  aria-label="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-800 disabled:opacity-30"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <p className="text-sm font-extrabold" aria-live="polite">
                  {month ? monthLabel(month) : ""}
                </p>
                <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-800">
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {WD.map((w, i) => (
                  <span key={i} className="pb-1 text-[11px] font-bold text-slate-500" aria-hidden>
                    {w}
                  </span>
                ))}
                {cells.map((d, i) => {
                  if (!d) return <span key={`x${i}`} />;
                  const past = d < today;
                  const dayFit = !past ? fitFor(use, totes, d, addDays(d, len)) : null;
                  const dayDollies = !past && dollies ? fitFor(use, dollies, d, addDays(d, len), "dollies") : null;
                  const shortHere = !!dayFit?.shortDays.length || !!dayDollies?.shortDays.length;
                  const tracked = !!dayFit?.tracked || !!dayDollies?.tracked;
                  const on = d === date;
                  const inRental = !!date && d > date && d <= pickup;
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={past}
                      onClick={() => setDate(d)}
                      aria-pressed={on}
                      aria-label={`${nice(d)}${shortHere ? ", short" : tracked ? ", fits" : ""}`}
                      className={`relative flex h-9 items-center justify-center rounded-lg text-sm font-semibold tabular-nums transition ${
                        on ? "bg-yellow-400 text-slate-950" : past ? "text-slate-700" : inRental ? "bg-slate-800 text-white" : "text-slate-200 hover:bg-slate-800"
                      } ${d === pickup && !on ? "ring-2 ring-inset ring-yellow-400" : ""}`}
                    >
                      {Number(d.slice(8))}
                      {tracked && !on && (
                        <span className={`absolute bottom-0.5 h-1 w-1 rounded-full ${shortHere ? "bg-amber-400" : "bg-emerald-400"}`} aria-hidden />
                      )}
                    </button>
                  );
                })}
              </div>
              {use && (use.capacity !== null || use.dollyCapacity !== null) ? (
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden /> Fits
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden /> Short{dollies > 0 ? " on totes or dollies" : " on totes"}
                  </span>
                  <span>Outlined: pickup</span>
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500">Set &quot;Totes you own for rent&quot; in Settings to see what fits each day.</p>
              )}
            </div>

            {date && (
              <div
                className={`mt-3 rounded-xl px-3 py-2.5 text-sm ring-1 ${
                  (fit?.tracked && fit.shortDays.length) || dollyShort ? "bg-amber-400/10 text-amber-100 ring-amber-400/30" : "bg-emerald-400/10 text-emerald-100 ring-emerald-400/25"
                }`}
                role="status"
              >
                <p className="font-bold">
                  {nice(date)} → pickup {nice(pickup)}
                </p>
                {fit?.tracked ? (
                  fit.shortDays.length ? (
                    <p className="mt-0.5 flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                      <span>
                        Short {totes - fit.free} totes on {dayRun(fit.shortDays)} ({fit.free} free). You can still book it: add totes before drop-off.
                      </span>
                    </p>
                  ) : (
                    <p className="mt-0.5 flex items-center gap-1.5">
                      <Check className="h-4 w-4 text-emerald-400" aria-hidden /> {dollyShort ? "Totes fit." : "Fits."} {fit.free} totes free on the busiest day; this needs {totes}.
                    </p>
                  )
                ) : null}
                {dollyShort > 0 && dollyFit && (
                  <p className="mt-0.5 flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                    <span>
                      Short {dollyShort} {dollyShort === 1 ? "dolly" : "dollies"} on {dayRun(dollyFit.shortDays)} ({dollyFit.free} free). You can still book it: buy more by then.
                    </span>
                  </p>
                )}
              </div>
            )}

            {timeWindows.length > 0 && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["deliveryWindow", "Drop-off time"],
                    ["pickupWindow", "Pickup time"],
                  ] as const
                ).map(([k, l]) => (
                  <label key={k}>
                    <span className={label}>{l}</span>
                    <select className={field} value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))}>
                      <option value="">Not set yet</option>
                      {timeWindows.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </section>

          {/* Where */}
          <section className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <label>
              <span className={label}>Delivery address</span>
              <input className={field} value={f.address} onChange={set("address")} autoComplete="off" placeholder="Optional: they can add it" />
            </label>
            <label>
              <span className={label}>ZIP</span>
              <input className={field} inputMode="numeric" maxLength={5} value={f.zip} onChange={(e) => setF((x) => ({ ...x, zip: e.target.value.replace(/\D/g, "") }))} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
              <input type="checkbox" checked={elsewhere} onChange={(e) => setElsewhere(e.target.checked)} className="h-4 w-4 accent-yellow-400" /> Picking up at a different address
            </label>
            {elsewhere && (
              <>
                <label>
                  <span className={label}>Pickup address</span>
                  <input className={field} value={f.pickupAddress} onChange={set("pickupAddress")} autoComplete="off" />
                </label>
                <label>
                  <span className={label}>ZIP</span>
                  <input
                    className={field}
                    inputMode="numeric"
                    maxLength={5}
                    value={f.pickupZip}
                    onChange={(e) => setF((x) => ({ ...x, pickupZip: e.target.value.replace(/\D/g, "") }))}
                  />
                </label>
              </>
            )}
            <label className="sm:col-span-2">
              <span className={label}>Notes</span>
              <textarea className={`${field} min-h-[4rem]`} value={f.notes} onChange={set("notes")} placeholder="Gate code, stairs, anything for the drop-off" maxLength={500} />
            </label>
          </section>
        </div>

        <div className="border-t border-slate-800 bg-slate-950 px-5 py-4">
          {error && (
            <p className="mb-3 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-black tabular-nums">{tier ? formatCents(tier.price_cents) : "–"}</p>
              <p className="flex items-center gap-1 truncate text-xs text-slate-400">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden /> We email {first} to sign{paysOnline ? " and pay" : ""}
              </p>
            </div>
            <button
              type="submit"
              disabled={busy || !pkg}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-yellow-400 px-6 text-base font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Book it
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
