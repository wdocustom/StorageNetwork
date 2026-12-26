"use client";

// One booking: how to reach them, when and where, what they booked, and the
// one next step, which stays on screen at the bottom.

import { useState } from "react";
import { Check, FileSignature, Loader2, Mail, MapPin, MessageSquare, Phone, QrCode } from "lucide-react";
import { NEXT_BOOKING_STATUSES, TOTE_BUSINESS_ROOT_DOMAIN, type BookingStatus } from "@/lib/tote-business";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { mapsUrl } from "@/lib/tote-booking-links";
import { describeChange, type ToteChange } from "@/lib/tote-changes";
import { asksChange, isPacked, needsOk, nextStop, stopsOf } from "@/lib/tote-agenda";
import { reachBtn, shortDay, smsHref, telHref, weekDay } from "./area-ui";

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

const STATUS: Record<BookingStatus, [string, string]> = {
  requested: ["New request", "bg-yellow-400"],
  confirmed: ["Confirmed", "bg-sky-400"],
  delivered: ["With customer", "bg-emerald-400"],
  returned: ["Picked up", "bg-slate-500"],
  cancelled: ["Cancelled", "bg-red-400"],
};
const ACTION: Partial<Record<BookingStatus, string>> = { confirmed: "Confirm", delivered: "Mark delivered", returned: "Mark picked up" };

const main = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-base font-extrabold disabled:opacity-60";
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const yellow = "bg-yellow-400 text-slate-950 hover:bg-yellow-300";
const quiet = "bg-slate-800 text-slate-100 hover:bg-slate-700";

export default function BookingPage({
  b,
  heading,
  slug,
  busy,
  error,
  paysOnline,
  shorts,
  buy,
  early,
  scanning,
  loaded,
  onApprove,
  onAnswer,
  onChangePaid,
  onMove,
  onLoad,
  onCheckIn,
}: {
  b: ToteBusinessBooking;
  heading: React.Ref<HTMLHeadingElement>;
  slug: string;
  busy: boolean;
  error: string;
  paysOnline: boolean;
  /** Waiting on the owner's OK: what they're short on (empty: it fits now; null: not counted) */
  shorts: string[] | null;
  /** Dollies or extras to buy for it, as a sentence; empty when they have enough */
  buy: string;
  /** Customers who could be ready early instead */
  early: React.ReactNode;
  /** Tote manager on: totes are scanned out before delivery */
  scanning: boolean;
  loaded: number;
  onApprove: () => void;
  /** Yes or no to a change they asked for. short: say yes even though it leaves too few totes. */
  onAnswer: (c: ToteChange, yes: boolean, reply: string, anyway: boolean) => Promise<{ short?: number }>;
  /** They paid for a change some other way */
  onChangePaid: (c: ToteChange) => void;
  onMove: (next: BookingStatus, opts?: { skipScan?: boolean }) => void;
  onLoad: () => void;
  /** Scan totes back in at pickup */
  onCheckIn: () => void;
}) {
  const first = b.customer_name.split(" ")[0];
  const asks = needsOk(b);
  const packed = isPacked(b);
  const change = asksChange(b) ? b.changes!.find((c) => c.status === "open")! : null;
  const owed = (b.changes ?? []).filter((c) => c.payment === "due");
  const [status, dot] = asks ? ["Needs your OK", "bg-amber-400"] : change ? ["Asked for a change", "bg-amber-400"] : packed ? ["Packed and ready for pickup", "bg-yellow-400"] : STATUS[b.status];
  const ended = b.status === "returned" ? b.returned_at : b.status === "cancelled" ? b.cancelled_at : null;
  const pay =
    b.payment_status === "paid" ? "Paid" : b.payment_status === "refunded" ? "Refunded" : b.status === "cancelled" ? "Not paid" : b.pay_requested_at ? "Due, pay link sent" : "Due";

  // Packed and waiting, even if never marked delivered: pick it up
  const nexts: BookingStatus[] = asks ? [] : packed ? ["returned"] : NEXT_BOOKING_STATUSES[b.status].filter((n) => n !== "cancelled" && !!b.delivery_date && !!b.delivery_address);
  const canCancel = !asks && NEXT_BOOKING_STATUSES[b.status].includes("cancelled");
  const needsLoading = !asks && scanning && !packed && !!b.delivery_date && (b.status === "requested" || b.status === "confirmed");
  const allLoaded = loaded >= b.tote_count;
  const loadFirst = needsLoading && b.status === "confirmed" && !allLoaded;
  // Pickup: scan each tote back in (keeps a condition photo of each one)
  const canCheckIn = scanning && (packed || b.status === "delivered" || b.status === "returned");

  const s = stopsOf(b);
  const upNext = nextStop(b)?.kind;
  const stops = b.delivery_date ? ([["Drop-off", s.dropoff], ["Pickup", s.pickup]] as const) : null;
  const facts: [string, React.ReactNode][] = [
    ["Package", `${b.package_name}, ${span(b.duration_days)}`],
    ["Totes", String(b.tote_count)],
    ...((b.dolly_count ?? 0) > 0 ? ([["Dollies", String(b.dolly_count)]] as [string, string][]) : []),
    ...(b.extras?.length ? ([["Extras", b.extras.map((x) => `${x.name}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join(", ")]] as [string, string][]) : []),
    ...(b.discount_cents > 0 ? ([["Discount", `${b.discount_code ?? "Code"}, ${money(b.discount_cents)} off`]] as [string, string][]) : []),
    ["Total", `${money(b.price_cents)}, ${pay.charAt(0).toLowerCase()}${pay.slice(1)}`],
    [
      "Agreement",
      b.agreement_signed_at ? (
        <a
          key="a"
          href={`https://${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}/booking/${b.access_token}/agreement`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-semibold text-yellow-400 underline-offset-4 hover:underline"
        >
          <FileSignature className="h-4 w-4" aria-hidden /> Signed
        </a>
      ) : (
        "Not signed yet"
      ),
    ],
    ...(b.entered_by_owner ? ([["Booked by", "You"]] as [string, string][]) : []),
  ];

  const bar = asks || nexts.length > 0 || needsLoading || canCheckIn;

  return (
    <div className="space-y-4">
      <div>
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-black outline-none">
          {b.customer_name}
        </h1>
        <p className="mt-1 flex items-center gap-2 text-sm">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
          <span className="font-bold">
            {status}
            {ended ? ` ${shortDay(ended.slice(0, 10))}` : ""}
          </span>
        </p>
      </div>

      <div className="flex gap-2">
        {b.customer_phone && (
          <>
            <a href={telHref(b.customer_phone)} className={reachBtn} aria-label={`Call ${first}`}>
              <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> Call
            </a>
            <a href={smsHref(b.customer_phone)} className={reachBtn} aria-label={`Text ${first}`}>
              <MessageSquare className="h-4 w-4 text-yellow-400" aria-hidden /> Text
            </a>
          </>
        )}
        <a href={`mailto:${b.customer_email}`} className={reachBtn} aria-label={`Email ${first}`}>
          <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> Email
        </a>
      </div>

      {asks && (
        <div className="rounded-2xl bg-amber-400/10 p-4 text-sm text-amber-100 ring-1 ring-amber-400/30">
          <p className="font-bold">{shorts === null ? "They asked for dates when you were short on totes." : shorts.length ? `${shorts.join(". ")}.` : "The totes fit now: enough freed up since they asked."}</p>
          <p className="mt-1">
            {shorts && !shorts.length ? "Approve it" : "Approve it if you can make it work"}, and we email {first} {paysOnline ? "a link to pay" : "a confirmation"}.
          </p>
        </div>
      )}

      {change && <ChangeAsk key={change.id} c={change} b={b} first={first} busy={busy} onAnswer={onAnswer} />}
      {owed.map((c) => (
        <div key={c.id} className="rounded-2xl bg-slate-900 px-4 pb-1 pt-4 text-sm">
          <p>
            <b className="text-base">{money(c.price_cents)} still to pay</b> for {lower(describeChange(c))}. {first} can pay it from their rental page.
          </p>
          <button type="button" disabled={busy} onClick={() => onChangePaid(c)} className="min-h-11 rounded-lg font-bold text-yellow-400 underline-offset-4 hover:underline disabled:opacity-60">
            They paid me another way
          </button>
        </div>
      ))}

      {buy && <p className="rounded-2xl bg-amber-400/10 p-4 text-sm font-bold text-amber-100 ring-1 ring-amber-400/30">{buy}</p>}
      {early}

      {/* When and where */}
      {stops ? (
        <ul className="divide-y divide-slate-800 rounded-2xl bg-slate-900">
          {stops.map(([what, x]) => {
            const over = b.status === "returned" || (x.kind === "dropoff" && (b.status === "delivered" || packed));
            return (
              <li key={what} className={`p-4 ${over || b.status === "cancelled" ? "text-slate-400" : ""}`}>
                <p className="flex items-center gap-2 text-sm">
                  <span className={`h-2 w-2 rounded-full ${over ? "bg-slate-600" : x.kind === "dropoff" ? "bg-yellow-400" : "bg-sky-400"}`} aria-hidden />
                  <span className="font-semibold">{what}</span>
                  {over ? <span>Done</span> : upNext === x.kind && b.status !== "requested" ? <span className="text-slate-400">Next</span> : null}
                </p>
                <p className="mt-1 text-lg font-extrabold leading-snug">
                  {x.date ? weekDay(x.date) : "No date yet"}
                  {x.window && <span className="font-semibold">, {x.window}</span>}
                </p>
                {x.address && (
                  <a
                    href={mapsUrl(x.address, x.zip)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 flex min-h-11 items-center gap-2 text-sm text-slate-200 underline decoration-slate-600 underline-offset-4 hover:text-yellow-400"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span>
                      {x.address}
                      {x.zip && !x.address.includes(x.zip) ? `, ${x.zip}` : ""}
                    </span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {b.status !== "cancelled" && !asks && (!b.delivery_date || !b.delivery_address) && (
        <p className="rounded-2xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-400/30">
          {b.delivery_date ? `Dates reserved. Waiting on ${first}'s address and phone.` : `Waiting on ${first}'s move details.`} We&apos;ll remind them by email.
        </p>
      )}

      {b.notes && (
        <div className="rounded-2xl bg-slate-900 p-4 text-sm">
          <h2 className="font-semibold text-slate-400">Notes from the booking</h2>
          <p className="mt-1 whitespace-pre-line text-base">{b.notes}</p>
        </div>
      )}

      <dl className="divide-y divide-slate-800 rounded-2xl bg-slate-900 px-4 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-slate-400">{k}</dt>
            <dd className="min-w-0 text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {canCancel && (
        <button type="button" disabled={busy} onClick={() => onMove("cancelled")} className="min-h-11 rounded-lg text-sm font-semibold text-red-300 hover:text-red-200 disabled:opacity-60">
          Cancel this booking
        </button>
      )}

      {/* The next step */}
      {(bar || error) && (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-800 bg-slate-950/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          {error && (
            <p className="mb-2 text-sm font-semibold text-red-400" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            {asks && (
              <>
                <button type="button" disabled={busy} onClick={() => onMove("cancelled")} className={`${main} ${quiet}`}>
                  Decline
                </button>
                <button type="button" disabled={busy} onClick={onApprove} className={`${main} ${yellow} !flex-[2]`}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Approve
                </button>
              </>
            )}
            {canCheckIn && (
              <button type="button" onClick={onCheckIn} className={`${main} ${quiet}`}>
                <QrCode className="h-4 w-4" aria-hidden /> Check in totes
              </button>
            )}
            {needsLoading && (
              <button type="button" onClick={onLoad} className={`${main} ${loadFirst ? yellow : allLoaded ? "bg-emerald-400/10 text-emerald-300" : quiet}`}>
                {allLoaded ? <Check className="h-4 w-4" aria-hidden /> : <QrCode className="h-4 w-4" aria-hidden />}
                {allLoaded ? "Loaded" : "Load totes"} {loaded}/{b.tote_count}
              </button>
            )}
            {nexts.map((next) => (
              <button
                key={next}
                type="button"
                disabled={busy}
                onClick={() => {
                  // Totes not all scanned (some aren't labeled yet): their call
                  if (next === "delivered" && needsLoading && !allLoaded) {
                    if (!window.confirm(`Only ${loaded} of ${b.tote_count} totes are scanned onto this order. Mark delivered anyway?`)) return;
                    return onMove(next, { skipScan: true });
                  }
                  onMove(next);
                }}
                className={`${main} ${loadFirst ? quiet : yellow}`}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {ACTION[next]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** What they'd like to change, next to what it is now, with yes and no. */
function ChangeAsk({
  c,
  b,
  first,
  busy,
  onAnswer,
}: {
  c: ToteChange;
  b: ToteBusinessBooking;
  first: string;
  busy: boolean;
  onAnswer: (c: ToteChange, yes: boolean, reply: string, anyway: boolean) => Promise<{ short?: number }>;
}) {
  const [reply, setReply] = useState("");
  const [short, setShort] = useState(0);
  const at = (d: string | null, w: string | null) => [d && weekDay(d), w].filter(Boolean).join(", ");
  const to = (a: string | null, z: string | null) => [a, z].filter(Boolean).join(", ");
  const rows = (
    [
      [c.delivery_date || c.delivery_window, "Drop-off", at(b.delivery_date, b.delivery_window), at(c.delivery_date ?? b.delivery_date, c.delivery_window ?? b.delivery_window)],
      [c.pickup_date || c.pickup_window, "Pickup", at(b.pickup_date, b.pickup_window), at(c.pickup_date ?? b.pickup_date, c.pickup_window ?? b.pickup_window)],
      [c.delivery_address, "Drop-off at", to(b.delivery_address, b.delivery_zip), to(c.delivery_address, c.delivery_zip)],
      [c.pickup_address, "Pickup at", to(b.pickup_address ?? b.delivery_address, b.pickup_address ? b.pickup_zip : b.delivery_zip), to(c.pickup_address, c.pickup_zip)],
    ] as [unknown, string, string, string][]
  ).filter(([on]) => on);
  const answer = async (yes: boolean) => setShort((await onAnswer(c, yes, reply, short > 0)).short ?? 0);
  return (
    <section className="rounded-2xl bg-amber-400/10 p-4 ring-1 ring-amber-400/30" aria-labelledby="ask-title">
      <h2 id="ask-title" className="text-lg font-extrabold text-amber-100">
        {c.kind === "longer" ? `${first} wants to keep the totes ${c.add_days === 7 ? "another week" : `${c.add_days / 7} more weeks`}` : c.kind === "dates" ? `${first} asked for a new date or time` : `${first} asked to change the address`}
      </h2>
      <dl className="mt-2 space-y-2">
        {rows.map(([, k, was, will]) => (
          <div key={k}>
            <dt className="text-sm text-amber-100/80">{k}</dt>
            <dd>
              <span className="block text-sm text-slate-400 line-through">
                <span className="sr-only">Now </span>
                {was}
              </span>
              <span className="block font-bold">
                <span className="sr-only">Would be </span>
                {will}
              </span>
            </dd>
          </div>
        ))}
        {c.price_cents > 0 && (
          <div>
            <dt className="text-sm text-amber-100/80">Adds</dt>
            <dd className="font-bold">
              {money(c.price_cents)}{b.payment_status === "paid" ? ", paid by card from their rental page" : ", added to their total"}
            </dd>
          </div>
        )}
      </dl>
      {c.note && <p className="mt-2 text-sm">They wrote: &ldquo;{c.note}&rdquo;</p>}
      <input
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        maxLength={300}
        placeholder={`Add a note to ${first} (optional)`}
        aria-label={`Note to ${first}`}
        className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-base outline-none placeholder:text-slate-500 focus:border-yellow-400"
      />
      {short > 0 && (
        <p className="mt-3 text-sm font-bold text-amber-100" role="alert">
          That leaves you {short} {short === 1 ? "tote" : "totes"} short on some of those days. You can still say yes if you can make it work.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={() => answer(false)} className={`${main} ${quiet}`}>
          Say no
        </button>
        <button type="button" disabled={busy} onClick={() => answer(true)} className={`${main} ${yellow} !flex-[2]`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {short ? "Say yes anyway" : "Say yes"}
        </button>
      </div>
      <p className="mt-2 text-sm text-amber-100/80">We email {first} your answer.</p>
    </section>
  );
}
