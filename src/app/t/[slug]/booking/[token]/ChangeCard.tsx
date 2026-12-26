"use client";

// Asking the business to change a confirmed rental: keep the totes longer,
// other dates, another address. The business answers; nothing moves until
// it's a yes. Also shows what they asked, the answer, and what's left to pay.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronRight, CreditCard, Hourglass, Loader2, MapPin, Minus, Plus } from "lucide-react";
import { askForChange, confirmChangePayment, startChangePayment, withdrawChange } from "@/app/actions/tote-changes";
import type { CustomerBooking } from "@/app/actions/tote-reviews";
import { checkChange, describeChange, hasTotes, MAX_EXTRA_WEEKS, PICKUP_SLACK_DAYS, plural, type ChangeInput, type ChangeKind, type ToteChange } from "@/lib/tote-changes";
import { addDays } from "@/lib/tote-move-details";
import { formatCents } from "@/lib/tote-business";

const field =
  "w-full rounded-[var(--r-in)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#66758A] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";
const card = "rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6";
const primary = "flex min-h-12 items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white hover:brightness-125 disabled:opacity-60";
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export default function ChangeCard({ data, token, today }: { data: CustomerBooking; token: string; today: string }) {
  const { business: biz, booking: b, changes } = data;
  const router = useRouter();
  const [latest, setLatest] = useState<ToteChange | null>(changes.latest);
  useEffect(() => setLatest(changes.latest), [changes.latest]);
  const [picked, setPicked] = useState<ChangeKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paid, setPaid] = useState(false);

  // Back from the payment page: ?change=<session>
  useEffect(() => {
    const session = new URLSearchParams(window.location.search).get("change");
    if (!session) return;
    window.history.replaceState(null, "", window.location.pathname);
    confirmChangePayment(biz.slug, token, session)
      .then((r) => {
        if (r.status === "paid") {
          setPaid(true);
          router.refresh();
        } else setError(r.status === "pending" ? "Your payment is still processing. Check back in a few minutes." : `We couldn't find that payment. If you were charged, contact ${biz.name}.`);
      })
      .catch(() => setError("We couldn't check your payment. Refresh in a moment."));
  }, [biz.slug, biz.name, token, router]);

  const waiting = latest?.status === "open" ? latest : null;
  // An answer stays up for a week
  const answered = latest && latest.answered_at && (latest.status === "approved" || latest.status === "declined") && Date.parse(latest.answered_at) > Date.parse(`${today}T12:00:00Z`) - 8 * 86_400_000 ? latest : null;
  const out = hasTotes(b, today);

  const cancel = async () => {
    setBusy(true);
    setError("");
    const r = await withdrawChange(biz.slug, token, waiting!.id).catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
    setBusy(false);
    if (r.ok) setLatest(null);
    else setError(r.error);
    router.refresh();
  };
  const pay = async (c: ToteChange) => {
    setBusy(true);
    setError("");
    const r = await startChangePayment(biz.slug, token, c.id).catch(() => ({ ok: false as const, error: "We couldn't open payment. Try again." }));
    if (r.ok) window.location.href = r.url;
    else {
      setBusy(false);
      setError(r.error);
    }
  };

  const rows: Record<ChangeKind, [string, string, typeof MapPin]> = {
    longer: ["Keep them longer", changes.weekCents ? `${formatCents(changes.weekCents)} a week` : "Free", Hourglass],
    dates: [out ? "Change your pickup day" : "Change your dates", "", CalendarDays],
    address: [out ? "Change the pickup address" : "Change the address", "", MapPin],
  };
  if (!waiting && !answered && !changes.due.length && !changes.kinds.length && !paid && !error) return null;

  return (
    <section className={card} aria-labelledby="change-title">
      {paid && (
        <p className="mb-4 flex items-center gap-2 font-bold" role="status">
          <Check className="h-5 w-5 shrink-0" aria-hidden /> Paid. Thank you! Your receipt is in your email.
        </p>
      )}
      {!paid &&
        changes.due.map((c) => (
          <div key={c.id} className="mb-5">
            <h2 className="text-xl font-extrabold">{biz.name} said yes</h2>
            <p className="mt-1 text-[#3F5068]">
              {describeChange(c)}. That adds {formatCents(c.price_cents)}.
            </p>
            {changes.payOnline ? (
              <button type="button" onClick={() => pay(c)} disabled={busy} className={`${primary} mt-3 w-full`}>
                {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <CreditCard className="h-5 w-5" aria-hidden />} Pay {formatCents(c.price_cents)}
              </button>
            ) : (
              <p className="mt-2 font-bold">Pay {biz.name} directly.</p>
            )}
          </div>
        ))}

      {waiting ? (
        <div role="status">
          <h2 id="change-title" className="text-xl font-extrabold">
            Waiting for {biz.name}
          </h2>
          <p className="mt-1 text-[#3F5068]">
            You asked for: {describeChange(waiting)}
            {waiting.price_cents ? `, for ${formatCents(waiting.price_cents)} more` : ""}. We&apos;ll email you their answer. Your rental stays the same until then.
          </p>
          <button type="button" onClick={cancel} disabled={busy} className="mt-1 min-h-11 font-bold underline underline-offset-4 disabled:opacity-60">
            Cancel this request
          </button>
        </div>
      ) : (
        <>
          {answered && answered.payment !== "due" && (
            <div className="mb-5" role="status">
              <h2 className="text-xl font-extrabold">{answered.status === "approved" ? `${biz.name} said yes` : `${biz.name} can't make that change`}</h2>
              <p className="mt-1 text-[#3F5068]">
                {describeChange(answered)}.{answered.status === "declined" ? " Your rental stays as it was." : answered.price_cents && answered.payment === "none" ? ` We added ${formatCents(answered.price_cents)} to your total.` : ""}
              </p>
              {answered.reply && <p className="mt-1 text-[#3F5068]">They wrote: &ldquo;{answered.reply}&rdquo;</p>}
            </div>
          )}
          {changes.kinds.length > 0 && (
            <>
              <h2 id="change-title" className="text-xl font-extrabold">
                Need to change something?
              </h2>
              <p className="mt-1 text-[#3F5068]">Ask here and {biz.name} will confirm it.</p>
              <ul className="mt-3 divide-y divide-[#E6EAF0] border-t border-[#E6EAF0]">
                {changes.kinds.map((k) => {
                  const [label, aside, Icon] = rows[k];
                  const on = picked === k;
                  return (
                    <li key={k}>
                      <button
                        type="button"
                        aria-expanded={on}
                        onClick={() => {
                          setPicked(on ? null : k);
                          setError("");
                        }}
                        className="flex min-h-14 w-full items-center gap-3 rounded-[var(--r-in)] text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)]"
                      >
                        <Icon className="h-5 w-5 shrink-0 text-[#56657B]" aria-hidden />
                        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                          <span className="text-lg font-bold">{label}</span>
                          {aside && <span className="text-[#3F5068]">{aside}</span>}
                        </span>
                        <ChevronRight className={`h-5 w-5 shrink-0 text-[#66758A] transition-transform motion-reduce:transition-none ${on ? "rotate-90" : ""}`} aria-hidden />
                      </button>
                      {on && (
                        <ChangeForm
                          kind={k}
                          data={data}
                          token={token}
                          today={today}
                          onSent={(c) => {
                            setPicked(null);
                            setLatest(c);
                            router.refresh();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
      {error && (
        <p className="mt-3 font-semibold text-red-700" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function ChangeForm({ kind, data, token, today, onSent }: { kind: ChangeKind; data: CustomerBooking; token: string; today: string; onSent: (c: ToteChange) => void }) {
  const { business: biz, booking: b, rules, changes } = data;
  const out = hasTotes(b, today);
  const [weeks, setWeeks] = useState(1);
  const [drop, setDrop] = useState(b.delivery_date!);
  const [pickup, setPickup] = useState(b.pickup_date!);
  const [windows, setWindows] = useState({ delivery: b.delivery_window ?? "", pickup: b.pickup_window ?? "" });
  const [where, setWhere] = useState({ address: b.delivery_address ?? "", zip: b.delivery_zip ?? "", pickupAddress: b.pickup_street ?? "", pickupZip: b.pickup_zip ?? "" });
  const [elsewhere, setElsewhere] = useState(out || !!b.pickup_street);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const input: ChangeInput = {
    kind,
    note,
    ...(kind === "longer" ? { weeks } : {}),
    ...(kind === "dates" ? { deliveryDate: drop, pickupDate: pickup, deliveryWindow: windows.delivery || undefined, pickupWindow: windows.pickup || undefined } : {}),
    ...(kind === "address" ? { ...(out ? {} : { address: where.address, zip: where.zip }), ...(elsewhere ? { pickupAddress: where.pickupAddress, pickupZip: where.pickupZip } : {}) } : {}),
  };
  // The same check the server runs, for what they'd get. ZIPs and distance are checked when it's sent.
  const seen = checkChange(
    input,
    { ...b, pickup_address: b.pickup_street },
    { today, minNoticeDays: 0, closedWeekdays: rules.closedWeekdays, blocks: rules.blocks, timeWindows: rules.timeWindows, serviceZips: [], weekCents: changes.weekCents, feeTo: () => 0, businessName: biz.name },
  );
  const touched = kind === "longer" || (kind === "dates" ? drop !== b.delivery_date || pickup !== b.pickup_date || windows.delivery !== (b.delivery_window ?? "") || windows.pickup !== (b.pickup_window ?? "") : false);
  const newPickup = kind === "longer" ? addDays(b.pickup_date!, weeks * 7) : kind === "dates" && !out && drop ? addDays(drop, b.duration_days) : null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await askForChange(biz.slug, token, input).catch(() => ({ ok: false as const, error: "That didn't send. Try again." }));
    setBusy(false);
    if (r.ok) onSent(r.change);
    else setError(r.error);
  };
  const step = "flex h-12 w-12 items-center justify-center rounded-full bg-[var(--page)] ring-1 ring-[var(--line)] disabled:opacity-40";

  return (
    <form onSubmit={send} className="space-y-4 pb-5 pt-1">
      {kind === "longer" && (
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-lg font-bold" aria-live="polite">
              {plural(weeks, "more week")}
              {changes.weekCents ? `, ${formatCents(weeks * changes.weekCents)}` : ""}
            </p>
            <p className="text-[#3F5068]">Pickup moves to {longDay(newPickup!)}.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className={step} aria-label="One week less" disabled={weeks <= 1} onClick={() => setWeeks((w) => w - 1)}>
              <Minus className="h-5 w-5" aria-hidden />
            </button>
            <button type="button" className={step} aria-label="One week more" disabled={weeks >= MAX_EXTRA_WEEKS} onClick={() => setWeeks((w) => w + 1)}>
              <Plus className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>
      )}

      {kind === "dates" && (
        <>
          {out ? (
            <label className="block font-bold">
              New pickup day
              <input type="date" required value={pickup} min={addDays(today, 1)} max={addDays(b.pickup_date!, PICKUP_SLACK_DAYS)} onChange={(e) => setPickup(e.target.value)} className={`${field} mt-1.5 font-normal`} />
            </label>
          ) : (
            <label className="block font-bold">
              New drop-off day
              <input type="date" required value={drop} min={rules.earliest} onChange={(e) => setDrop(e.target.value)} className={`${field} mt-1.5 font-normal`} />
              {newPickup && <span className="mt-1.5 block font-normal text-[#3F5068]">Pickup: {longDay(newPickup)}</span>}
            </label>
          )}
          {rules.timeWindows.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(out ? (["pickup"] as const) : (["delivery", "pickup"] as const)).map((k) => (
                <label key={k} className="block font-bold">
                  {k === "delivery" ? "Drop-off time" : "Pickup time"}
                  <select value={windows[k]} onChange={(e) => setWindows((w) => ({ ...w, [k]: e.target.value }))} className={`${field} mt-1.5 font-normal`}>
                    {!windows[k] && <option value="">Any time</option>}
                    {rules.timeWindows.map((w) => (
                      <option key={w}>{w}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </>
      )}

      {kind === "address" && (
        <>
          {!out && <Address label="Drop-off address" address={where.address} zip={where.zip} onChange={(address, zip) => setWhere((w) => ({ ...w, address, zip }))} />}
          {!out && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={elsewhere} onChange={(e) => setElsewhere(e.target.checked)} className="h-5 w-5 accent-[var(--deep)]" />
              Pick them up at a different address
            </label>
          )}
          {elsewhere && <Address label="Pickup address" address={where.pickupAddress} zip={where.pickupZip} onChange={(pickupAddress, pickupZip) => setWhere((w) => ({ ...w, pickupAddress, pickupZip }))} />}
        </>
      )}

      <label className="block font-bold">
        Add a note <span className="font-normal text-[#56657B]">(optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={`${field} mt-1.5 font-normal`} />
      </label>
      {(error || (touched && !seen.ok)) && (
        <p className="font-semibold text-red-700" role="alert">
          {error || (!seen.ok && seen.error)}
        </p>
      )}
      <button type="submit" disabled={busy || (touched && !seen.ok)} className={`${primary} w-full`}>
        {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Ask {biz.name}
      </button>
      {kind === "longer" && changes.weekCents > 0 && <p className="text-sm text-[#56657B]">You&apos;re not charged now. {b.payment_status === "paid" ? "If they say yes, you can pay here." : "If they say yes, it's added to your total."}</p>}
    </form>
  );
}

function Address({ label, address, zip, onChange }: { label: string; address: string; zip: string; onChange: (address: string, zip: string) => void }) {
  return (
    <div className="grid grid-cols-[1fr_6.5rem] gap-3">
      <label className="block min-w-0 font-bold">
        {label}
        <input required value={address} onChange={(e) => onChange(e.target.value, zip)} autoComplete="street-address" maxLength={200} className={`${field} mt-1.5 font-normal`} />
      </label>
      <label className="block font-bold">
        ZIP
        <input required value={zip} onChange={(e) => onChange(address, e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" autoComplete="postal-code" className={`${field} mt-1.5 font-normal`} />
      </label>
    </div>
  );
}
