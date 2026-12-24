"use client";

// One booking: how to reach them, when and where, what they booked, and the
// one next step, which stays on screen at the bottom.

import { Check, FileSignature, Loader2, Mail, MapPin, MessageSquare, Phone, QrCode } from "lucide-react";
import { NEXT_BOOKING_STATUSES, TOTE_BUSINESS_ROOT_DOMAIN, type BookingStatus } from "@/lib/tote-business";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { mapsUrl } from "@/lib/tote-booking-links";
import { isPacked, needsOk, nextStop, stopsOf } from "@/lib/tote-agenda";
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
  onMove: (next: BookingStatus, opts?: { skipScan?: boolean }) => void;
  onLoad: () => void;
  /** Scan totes back in at pickup */
  onCheckIn: () => void;
}) {
  const first = b.customer_name.split(" ")[0];
  const asks = needsOk(b);
  const packed = isPacked(b);
  const [status, dot] = asks ? ["Needs your OK", "bg-amber-400"] : packed ? ["Packed and ready for pickup", "bg-yellow-400"] : STATUS[b.status];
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
