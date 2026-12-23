"use client";

// One booking on the Bookings screen, built to decide fast: who, where it
// stands, when and where, and the one next step. Everything else (the
// agreement, texting, cancelling) is one tap away in the ⋯ menu.

import { useEffect, useRef, useState } from "react";
import { Check, FileSignature, Loader2, Mail, MessageSquare, MoreHorizontal, Phone, QrCode, X } from "lucide-react";
import { NEXT_BOOKING_STATUSES, TOTE_BUSINESS_ROOT_DOMAIN, type BookingStatus } from "@/lib/tote-business";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { mapsUrl } from "@/lib/tote-booking-links";

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

const STATUS: Record<BookingStatus, [string, string]> = {
  requested: ["New request", "bg-yellow-400"],
  confirmed: ["Confirmed", "bg-sky-400"],
  delivered: ["With customer", "bg-emerald-400"],
  returned: ["Picked up", "bg-slate-500"],
  cancelled: ["Cancelled", "bg-red-400"],
};
const ACTION: Partial<Record<BookingStatus, string>> = { confirmed: "Confirm", delivered: "Mark delivered", returned: "Mark picked up" };

const iconBtn =
  "flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition hover:bg-slate-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400";

export default function BookingCard({
  b,
  slug,
  busy,
  scanning,
  loaded,
  onMove,
  onLoad,
  onCheckIn,
}: {
  b: ToteBusinessBooking;
  slug: string;
  busy: boolean;
  /** Tote manager on: totes are scanned out before delivery */
  scanning: boolean;
  loaded: number;
  onMove: (next: BookingStatus, opts?: { skipScan?: boolean }) => void;
  onLoad: () => void;
  /** Scan totes back in at pickup (tote manager on) */
  onCheckIn?: () => void;
}) {
  const first = b.customer_name.split(" ")[0];
  const ready = !!b.pickup_requested_at && (b.status === "confirmed" || b.status === "delivered");
  const [status, dot] = ready ? ["Ready for pickup", "bg-yellow-400"] : STATUS[b.status];
  // Finished: when it ended
  const ended = b.status === "returned" ? b.returned_at : b.status === "cancelled" ? b.cancelled_at : null;
  const label = ended ? `${status} ${new Date(ended).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : status;
  const pay =
    b.payment_status === "paid"
      ? `${money(b.price_cents)} paid`
      : b.payment_status === "refunded"
        ? `${money(b.price_cents)} refunded`
        : b.pay_requested_at
          ? `${money(b.price_cents)} · pay link sent`
          : `${money(b.price_cents)} due`;

  // The next step, and whether it can happen yet
  // Packed and waiting, even if never marked delivered: pick it up.
  const nexts: BookingStatus[] = ready ? ["returned"] : NEXT_BOOKING_STATUSES[b.status].filter((n) => n !== "cancelled" && !!b.delivery_date && !!b.delivery_address);
  const canCancel = NEXT_BOOKING_STATUSES[b.status].includes("cancelled");
  const needsLoading = scanning && !ready && !!b.delivery_date && (b.status === "requested" || b.status === "confirmed");
  const allLoaded = loaded >= b.tote_count;
  const loadFirst = needsLoading && b.status === "confirmed" && !allLoaded;
  // Pickup: scan each tote back in (keeps a condition photo of each one)
  const canCheckIn = scanning && !!onCheckIn && (ready || b.status === "delivered" || b.status === "returned");

  const stops = b.delivery_date
    ? ([
        ["Drop-off", b.delivery_date, b.delivery_window, b.delivery_address, b.delivery_zip],
        ["Pickup", b.pickup_date, b.pickup_window, b.pickup_address ?? b.delivery_address, b.pickup_address ? b.pickup_zip : b.delivery_zip],
      ] as const)
    : null;

  return (
    <li className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      {/* Who, and where it stands */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-extrabold leading-tight">{b.customer_name}</p>
          <p className="mt-1 flex items-center gap-2 text-sm">
            <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
            <span className={`whitespace-nowrap font-bold ${ready ? "text-yellow-300" : "text-white"}`}>{label}</span>
            <span className="truncate text-slate-400">{pay}</span>
          </p>
        </div>
        <div className="-mr-2 -mt-1 flex shrink-0">
          {b.customer_phone && (
            <a href={`tel:${b.customer_phone.replace(/[^\d+]/g, "")}`} className={iconBtn} aria-label={`Call ${first}`} title={`Call ${b.customer_phone}`}>
              <Phone className="h-[18px] w-[18px]" />
            </a>
          )}
          <a href={`mailto:${b.customer_email}`} className={iconBtn} aria-label={`Email ${first}`} title={b.customer_email}>
            <Mail className="h-[18px] w-[18px]" />
          </a>
          <More b={b} slug={slug} first={first} canCancel={canCancel} busy={busy} onCancel={() => onMove("cancelled")} />
        </div>
      </div>

      {/* What they booked */}
      <p className="mt-3 text-sm text-slate-300">
        {b.package_name} · {b.tote_count} totes{(b.dolly_count ?? 0) > 0 && ` · ${b.dolly_count} ${b.dolly_count === 1 ? "dolly" : "dollies"}`} · {span(b.duration_days)}
        {b.extras?.length > 0 && <> · {b.extras.map((x) => `${x.name}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join(", ")}</>}
        {b.discount_cents > 0 && <span className="text-slate-500"> · {b.discount_code} −{money(b.discount_cents)}</span>}
        {b.entered_by_owner && <span className="text-slate-500"> · booked by you</span>}
        {b.entered_by_owner && !b.agreement_signed_at && b.status !== "cancelled" && <span className="text-amber-300"> · not signed yet</span>}
      </p>

      {/* When and where */}
      {stops ? (
        <div className="mt-3 grid grid-cols-2 overflow-hidden rounded-xl bg-slate-950/60 ring-1 ring-slate-800">
          {stops.map(([what, date, window, address, zip], i) => (
            <div key={what} className={`min-w-0 p-3 ${i ? "border-l border-slate-800" : ""}`}>
              <p className="text-xs font-semibold text-slate-500">{what}</p>
              <p className="mt-0.5 font-bold">{date ? day(date) : "–"}</p>
              {window && <p className="text-sm text-slate-300">{window}</p>}
              {address && (
                <a
                  href={mapsUrl(address, zip)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block truncate text-sm text-slate-400 underline decoration-slate-700 underline-offset-4 hover:text-yellow-400"
                  title={`${address}${zip ? `, ${zip}` : ""}`}
                >
                  {address}
                </a>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200 ring-1 ring-amber-400/25">
          Waiting on {first}&apos;s move details. We&apos;ll remind them by email.
        </p>
      )}

      {stops && !b.delivery_address && b.status === "requested" && (
        <p className="mt-3 rounded-xl bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200 ring-1 ring-amber-400/25">
          Dates reserved. Waiting on {first}&apos;s address and phone. We&apos;ll remind them by email.
        </p>
      )}

      {b.notes && <p className="mt-3 border-l-2 border-slate-700 pl-3 text-sm text-slate-300">{b.notes}</p>}

      {/* The next step */}
      {(nexts.length > 0 || needsLoading || canCheckIn) && (
        <div className="mt-4 flex gap-2">
          {canCheckIn && (
            <button
              type="button"
              onClick={onCheckIn}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 text-sm font-bold text-slate-200 hover:bg-slate-700"
            >
              <QrCode className="h-4 w-4" /> Check in totes
            </button>
          )}
          {needsLoading && (
            <button
              type="button"
              onClick={onLoad}
              className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold ${
                loadFirst ? "bg-yellow-400 text-slate-950 hover:bg-yellow-300" : allLoaded ? "bg-emerald-400/10 text-emerald-300" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              {allLoaded ? <Check className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
              {allLoaded ? `Loaded ${b.tote_count}/${b.tote_count}` : `Load totes ${loaded}/${b.tote_count}`}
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
              className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold disabled:opacity-60 ${
                loadFirst ? "bg-slate-800 text-slate-200 hover:bg-slate-700" : "bg-yellow-400 text-slate-950 hover:bg-yellow-300"
              }`}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {ACTION[next]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function More({
  b,
  slug,
  first,
  canCancel,
  busy,
  onCancel,
}: {
  b: ToteBusinessBooking;
  slug: string;
  first: string;
  canCancel: boolean;
  busy: boolean;
  onCancel: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const item = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold hover:bg-slate-800 focus:bg-slate-800 focus:outline-none";
  const phone = b.customer_phone?.replace(/[^\d+]/g, "");
  if (!phone && !b.agreement_signed_at && !canCancel) return null;

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label="More" className={`${iconBtn} ${open ? "bg-slate-800" : ""}`}>
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-56 rounded-xl bg-slate-900 p-1.5 shadow-xl ring-1 ring-slate-700">
          {phone && (
            <a role="menuitem" href={`sms:${phone}`} className={item}>
              <MessageSquare className="h-4 w-4 text-slate-400" /> Text {first}
            </a>
          )}
          {b.agreement_signed_at && (
            <a
              role="menuitem"
              href={`https://${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}/booking/${b.access_token}/agreement`}
              target="_blank"
              rel="noopener noreferrer"
              className={item}
            >
              <FileSignature className="h-4 w-4 text-slate-400" /> Signed agreement
            </a>
          )}
          {canCancel && (
            <button
              role="menuitem"
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onCancel();
              }}
              className={`${item} text-red-300 disabled:opacity-60`}
            >
              <X className="h-4 w-4" /> Cancel booking
            </button>
          )}
        </div>
      )}
    </div>
  );
}
