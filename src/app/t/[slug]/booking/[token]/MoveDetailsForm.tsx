"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { saveMoveDetails, type CustomerBooking } from "@/app/actions/tote-reviews";
import { addDays } from "@/lib/tote-move-details";
import { closedReason, WEEKDAY_NAMES } from "@/lib/tote-schedule";

// ═══════════════════════════════════════════════════════════════════════════
// The customer's move details, added after booking from the link in their
// email: when, where (and where from, if pickup is at the new place), phone.
// ═══════════════════════════════════════════════════════════════════════════

const field =
  "w-full rounded-[var(--r-in)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8593A6] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";
const label = "mb-1.5 block text-sm font-bold";
const h3 = "text-xl font-extrabold tracking-tight";
const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export default function MoveDetailsForm({ data, token, onDone }: { data: CustomerBooking; token: string; onDone?: () => void }) {
  const router = useRouter();
  const { booking: b, rules, business: biz } = data;
  const [form, setForm] = useState({
    date: b.delivery_date ?? "",
    address: b.delivery_address ?? "",
    zip: b.delivery_zip ?? "",
    phone: b.customer_phone ?? "",
    notes: b.notes ?? "",
    pickupAddress: b.pickup_street ?? "",
    pickupZip: b.pickup_zip ?? "",
  });
  const [windows, setWindows] = useState({ delivery: b.delivery_window ?? "", pickup: b.pickup_window ?? "" });
  const [elsewhere, setElsewhere] = useState(!!b.pickup_street);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pickup = form.date ? addDays(form.date, b.duration_days) : "";
  // A drop-off or pickup on a closed day can't be booked: say so right away.
  const dateProblem = useMemo(() => {
    if (!form.date) return "";
    const drop = closedReason(form.date, rules.closedWeekdays, rules.blocks);
    if (drop) return `${drop}. Pick another delivery date.`;
    const back = closedReason(pickup, rules.closedWeekdays, rules.blocks);
    return back ? `Pickup would be ${nice(pickup)}. ${back}, so pick another delivery date.` : "";
  }, [form.date, pickup, rules]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dateProblem) return setError(dateProblem);
    if (rules.timeWindows.length && (!windows.delivery || !windows.pickup)) return setError("Pick a delivery time and a pickup time.");
    setBusy(true);
    setError("");
    const res = await saveMoveDetails(biz.slug, token, {
      deliveryDate: form.date,
      address: form.address,
      zip: form.zip,
      phone: form.phone,
      notes: form.notes,
      deliveryWindow: windows.delivery || undefined,
      pickupWindow: windows.pickup || undefined,
      pickupAddress: elsewhere ? form.pickupAddress : undefined,
      pickupZip: elsewhere ? form.pickupZip : undefined,
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    onDone?.();
    router.refresh();
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-8 rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-7">
      <section aria-labelledby="md-when">
        <h2 id="md-when" className={h3}>
          When should we drop them off?
        </h2>
        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
          <label className="block w-full max-w-[16rem]">
            <span className={label}>Delivery date</span>
            <input
              type="date"
              required
              min={rules.earliest}
              value={form.date}
              onChange={set("date")}
              className={field}
              aria-invalid={dateProblem ? true : undefined}
              aria-describedby={dateProblem ? "md-date-problem" : undefined}
            />
          </label>
          <p className="pb-3 text-[#3F5068]">
            {pickup ? (
              <>
                Picked up <strong className="text-[#0E1A2B]">{nice(pickup)}</strong>
              </>
            ) : (
              `Earliest ${nice(rules.earliest)}`
            )}
          </p>
          {dateProblem && (
            <p id="md-date-problem" role="alert" className="w-full text-sm font-semibold text-red-700">
              {dateProblem}
            </p>
          )}
          {!form.date && rules.closedWeekdays.length > 0 && (
            <p className="w-full text-sm text-[#56657B]">No drop-offs or pickups on {rules.closedWeekdays.map((d) => `${WEEKDAY_NAMES[d]}s`).join(", ")}.</p>
          )}
        </div>
        {rules.timeWindows.length > 0 && (
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {(["delivery", "pickup"] as const).map((k) => (
              <div key={k}>
                <p id={`md-win-${k}`} className={label}>
                  {k === "delivery" ? "Delivery time" : "Pickup time"}
                </p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby={`md-win-${k}`}>
                  {rules.timeWindows.map((w) => {
                    const on = windows[k] === w;
                    return (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={on}
                        key={w}
                        onClick={() => setWindows((x) => ({ ...x, [k]: w }))}
                        className={`min-h-11 rounded-[var(--r-btn)] px-3.5 font-bold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] ${
                          on ? "bg-[var(--deep)] text-white" : "bg-white text-[#0E1A2B] ring-1 ring-[var(--line)] hover:bg-[var(--page)]"
                        }`}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="md-where">
        <h2 id="md-where" className={h3}>
          Where?
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_10rem]">
          <label>
            <span className={label}>Delivery address and unit</span>
            <input className={field} required value={form.address} onChange={set("address")} autoComplete="street-address" />
          </label>
          <label>
            <span className={label}>ZIP code</span>
            <input className={field} inputMode="numeric" required maxLength={5} value={form.zip} onChange={set("zip")} autoComplete="postal-code" />
          </label>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-3 font-semibold">
          <input type="checkbox" checked={elsewhere} onChange={(e) => setElsewhere(e.target.checked)} className="h-5 w-5 shrink-0 accent-[var(--deep)]" />
          Pick them up from a different address (your new place)
        </label>
        {elsewhere && (
          <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_10rem]">
            <label>
              <span className={label}>Pickup address and unit</span>
              <input className={field} required value={form.pickupAddress} onChange={set("pickupAddress")} />
            </label>
            <label>
              <span className={label}>Pickup ZIP</span>
              <input className={field} inputMode="numeric" required maxLength={5} value={form.pickupZip} onChange={set("pickupZip")} />
            </label>
          </div>
        )}
      </section>

      <section aria-labelledby="md-reach" className="grid gap-4 sm:grid-cols-2">
        <h2 id="md-reach" className={`${h3} sm:col-span-2`}>
          How do we reach you?
        </h2>
        <label>
          <span className={label}>Phone</span>
          <input className={field} type="tel" required value={form.phone} onChange={set("phone")} autoComplete="tel" />
        </label>
        <label className="sm:col-span-2">
          <span className={label}>
            Anything we should know? <span className="font-normal text-[#56657B]">(optional)</span>
          </span>
          <textarea className={field} rows={2} placeholder="Gate code, stairs, where to leave them" value={form.notes} onChange={set("notes")} />
        </label>
      </section>

      <div>
        {error && (
          <p className="mb-4 rounded-[var(--r-in)] bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] px-6 text-lg font-extrabold ring-1 ring-black/10 transition hover:brightness-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] disabled:opacity-60 sm:w-auto"
          style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />}
          {b.delivery_address ? "Save changes" : "Send my move details"}
        </button>
      </div>
    </form>
  );
}
