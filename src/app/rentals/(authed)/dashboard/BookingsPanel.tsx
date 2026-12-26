"use client";

// Bookings: a to-do list. What needs an answer, then trips by day, one line
// each; a week at a glance on top. Tapping one opens it on its own page
// (address: ?tab=bookings#<id>) with everything about it and its next step.

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, CircleHelp, PackageCheck, PackageOpen, Plus, Truck, X } from "lucide-react";
import { getOrderScanCounts } from "@/app/actions/tote-manager";
import {
  approveToteBooking,
  askForEarlyPickup,
  getMyToteDailyUse,
  setBookingStatus,
  type ToteBusinessBooking,
  type ToteBusinessPackage,
  type ToteDailyUse,
} from "@/app/actions/tote-business";
import { answerChange, markChangePaid } from "@/app/actions/tote-changes";
import { describeChange, type ToteChange } from "@/lib/tote-changes";
import { formatCents, type BookingStatus } from "@/lib/tote-business";
import { earlyPickups, gearNote, gearShort, gearText, type EarlyPickup, type GearShort, type Owned } from "@/lib/tote-gear";
import { agenda, asksChange, isOpen, isPacked, needsOk, nextStop, tripsOn, weekFrom, type AgendaGroupId, type Stop } from "@/lib/tote-agenda";
import { AreaBar, barAction, list, localToday, moreBtn, row, search, shortDay, usePlace, weekDay } from "./area-ui";
import BookingPage from "./BookingPage";
import EarlyPickups from "./EarlyPickups";
import DispatchScanner from "./DispatchScanner";
import NewBookingSheet, { dayRun, fitFor } from "./NewBookingSheet";
import ScheduleCard from "./ScheduleCard";

type View = "open" | "calendar" | "done";
const VIEW_LABEL: Record<View, string> = { open: "To do", calendar: "Calendar", done: "Past" };
/** Groups that get long: a few, then "Show all" */
const SHOWN = 5;

/** How many totes this booking is short, in words; null when totes aren't counted */
export function shortsFor(b: ToteBusinessBooking, use: ToteDailyUse | null): string[] | null {
  if (!b.delivery_date || !b.pickup_date) return null;
  const f = fitFor(use, b.tote_count, b.delivery_date, b.pickup_date);
  if (!f.tracked) return null;
  return f.shortDays.length ? [`Short ${b.tote_count - f.free} totes on ${dayRun(f.shortDays)}`] : [];
}

/** "Buy 1 more hand truck, or ask Ava for an early pickup". Names only someone who has their totes now. */
function shortLine(buy: string, early?: { pickups: EarlyPickup<ToteBusinessBooking>[]; left: GearShort[] }): string {
  const who = early?.pickups.find((p) => p.booking.status === "delivered")?.booking;
  const name = who?.customer_name.split(" ")[0];
  const ask = !who ? "" : isPacked(who) ? `pick up from ${name} first` : who.early_pickup_asked_at ? "" : `ask ${name} for an early pickup`;
  // "Or" only when getting everything back would really cover it
  if (buy && ask && !early!.left.length) return `Buy ${buy}, or ${ask}`;
  if (buy) return `Buy ${buy}`;
  return ask.charAt(0).toUpperCase() + ask.slice(1);
}

export default function BookingsPanel({
  bookings,
  setBookings,
  live,
  slug,
  packages,
  gear,
  autoAsk,
  businessName,
  siteUrl,
  timeWindows,
  paysOnline,
  onSchedule,
  page,
  onPage,
  onBack,
  onHome,
}: {
  bookings: ToteBusinessBooking[];
  setBookings: React.Dispatch<React.SetStateAction<ToteBusinessBooking[]>>;
  live: boolean;
  slug: string;
  packages: ToteBusinessPackage[];
  /** What they own: dollies (null: not counted) and extras */
  gear: Owned;
  /** Early-pickup emails go out on their own */
  autoAsk: boolean;
  businessName: string;
  siteUrl: string;
  timeWindows: string[];
  paysOnline: boolean;
  /** Open Settings > Days you work */
  onSchedule: () => void;
  /** The open booking's id, from the address */
  page: string | null;
  onPage: (id: string) => void;
  onBack: () => void;
  onHome: () => void;
}) {
  const [view, setView] = useState<View>("open");
  const [day, setDay] = useState<string | null>(null);
  const [all, setAll] = useState<AgendaGroupId[]>([]);
  const [find, setFind] = useState("");
  const [pastShown, setPastShown] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // Tote manager on: each order's totes are scanned out before delivery
  const [scan, setScan] = useState<{ addonActive: boolean; counts: Record<string, number> }>({ addonActive: false, counts: {} });
  const [scanning, setScanning] = useState<{ b: ToteBusinessBooking; mode: "out" | "in" } | null>(null);
  const refreshScan = () => getOrderScanCounts().then(setScan).catch(() => {});
  // What's committed each day: what fits, for the new-booking sheet and requests waiting on an OK
  const [use, setUse] = useState<ToteDailyUse | null>(null);
  const refreshUse = () => getMyToteDailyUse().then(setUse).catch(() => {});
  useEffect(() => {
    refreshScan();
    refreshUse();
  }, []);

  const open = bookings.find((b) => b.id === page) ?? null;
  const openId = open?.id ?? null;
  const { heading, leaving } = usePlace(openId);
  useEffect(() => setError(""), [openId]);
  const pick = (b: ToteBusinessBooking) => {
    leaving();
    // It would cover the next step
    setToast("");
    onPage(b.id);
  };

  const [today] = useState(localToday);
  const groups = useMemo(() => agenda(bookings, today), [bookings, today]);
  const week = useMemo(() => weekFrom(today).map((d) => ({ d, trips: tripsOn(bookings, d) })), [bookings, today]);
  // Dollies or extras to buy, for bookings that haven't gone out yet
  const toBuy = useMemo(
    () => new Map(bookings.filter((b) => b.status === "requested" || b.status === "confirmed").map((b) => [b.id, gearShort(b, bookings, gear)] as const).filter(([, s]) => s.length)),
    [bookings, gear.dollies, gear.extras],
  );
  // Whose pickup is close enough to cover what a booking is short on
  const early = useMemo(
    () => new Map(bookings.filter((b) => b.status === "requested" || b.status === "confirmed").map((b) => [b.id, earlyPickups(b, bookings, gear)] as const).filter(([, e]) => e.pickups.length)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, gear.totes, gear.dollies, gear.extras],
  );
  const askEarly = async (b: ToteBusinessBooking) => {
    setError("");
    const res = await askForEarlyPickup(b.id).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!res.ok) return setError(res.error);
    setBookings((l) => l.map((x) => (x.id === b.id ? { ...x, early_pickup_asked_at: res.askedAt } : x)));
    setToast(`We emailed ${b.customer_name.split(" ")[0]}. You'll hear if they're ready.`);
  };
  const openCount = bookings.filter(isOpen).length;
  const past = useMemo(
    () => bookings.filter((b) => !isOpen(b)).sort((a, b) => (b.delivery_date ?? b.created_at).localeCompare(a.delivery_date ?? a.created_at)),
    [bookings],
  );
  const booked = bookings.filter((b) => b.status !== "requested" && b.status !== "cancelled").reduce((s, b) => s + b.price_cents, 0);
  const q = find.trim().toLowerCase();
  const pastHits = q ? past.filter((b) => [b.customer_name, b.customer_email, b.delivery_address].some((x) => x?.toLowerCase().includes(q))) : past;

  const done = (text: string) => {
    setToast(text);
    onBack();
  };

  const approve = async (b: ToteBusinessBooking) => {
    setBusy(true);
    setError("");
    const res = await approveToteBooking(b.id).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setBookings((l) => l.map((x) => (x.id === b.id ? { ...x, ...res.booking } : x)));
    refreshUse();
    const first = b.customer_name.split(" ")[0];
    done(res.booking.pay_requested_at ? `Approved. We emailed ${first} a link to pay.` : `Approved. We emailed ${first} their confirmation.`);
  };

  const answer = async (b: ToteBusinessBooking, c: ToteChange, yes: boolean, reply: string, anyway: boolean): Promise<{ short?: number }> => {
    setBusy(true);
    setError("");
    const res = await answerChange(c.id, yes, { reply, anyway }).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) {
      if ("short" in res) return { short: res.short };
      setError(res.error);
      return {};
    }
    setBookings((l) => l.map((x) => (x.id === b.id ? { ...x, ...res.booking } : x)));
    refreshUse();
    const first = b.customer_name.split(" ")[0];
    done(yes ? `Changed. We emailed ${first}${res.due ? ` a link to pay the ${formatCents(c.price_cents)}` : ""}.` : `We told ${first} it won't work this time.`);
    return {};
  };
  const changePaid = async (b: ToteBusinessBooking, c: ToteChange) => {
    if (!window.confirm(`Mark the ${formatCents(c.price_cents)} as paid? ${b.customer_name.split(" ")[0]} won't be asked for it again.`)) return;
    setBusy(true);
    setError("");
    const res = await markChangePaid(c.id).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setBookings((l) => l.map((x) => (x.id === b.id ? { ...x, ...res.booking } : x)));
  };

  const move = async (b: ToteBusinessBooking, next: BookingStatus, opts: { skipScan?: boolean } = {}) => {
    const first = b.customer_name.split(" ")[0];
    if (next === "cancelled") {
      const ask = needsOk(b)
        ? `Decline ${b.customer_name}'s request? We'll email them.`
        : b.payment_status === "paid"
          ? `Cancel ${b.customer_name}'s booking? They're refunded ${formatCents(b.price_cents)} in full from your Stripe balance, and we'll email them.`
          : `Cancel ${b.customer_name}'s booking? We'll email them.`;
      if (!window.confirm(ask)) return;
    }
    setBusy(true);
    setError("");
    const res = await setBookingStatus(b.id, next, opts).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    const now = new Date().toISOString();
    setBookings((l) =>
      l.map((x) =>
        x.id === b.id
          ? {
              ...x,
              status: res.status,
              payment_status: res.status === "cancelled" && x.payment_status === "paid" ? "refunded" : x.payment_status,
              ...(res.status === "returned" ? { returned_at: now } : res.status === "cancelled" ? { cancelled_at: now } : {}),
            }
          : x,
      ),
    );
    refreshUse();
    done(
      res.status === "confirmed"
        ? `Confirmed. ${first}'s drop-off is ${b.delivery_date ? weekDay(b.delivery_date) : "on your list"}.`
        : res.status === "delivered"
          ? `Marked delivered.${b.pickup_date ? ` ${first}'s pickup is ${weekDay(b.pickup_date)}.` : ""}`
          : res.status === "returned"
            ? `Marked picked up. ${first}'s rental is finished.`
            : needsOk(b)
              ? `Declined. We emailed ${first}.`
              : `Cancelled. We emailed ${first}.`,
    );
  };

  return (
    <div className="mx-auto max-w-2xl">
      {open ? (
        <>
          <AreaBar back="Bookings" onBack={onBack} />
          <BookingPage
            key={open.id}
            heading={heading}
            b={open}
            slug={slug}
            busy={busy}
            error={error}
            paysOnline={paysOnline}
            shorts={needsOk(open) ? shortsFor(open, use) : null}
            buy={open.delivery_date ? gearNote(toBuy.get(open.id) ?? [], weekDay(open.delivery_date)) : ""}
            early={
              early.has(open.id) ? (
                <EarlyPickups found={early.get(open.id)!} dropoff={open.delivery_date!} auto={autoAsk} today={today} businessName={businessName} siteUrl={siteUrl} onAsk={askEarly} onOpen={(id) => onPage(id)} />
              ) : null
            }
            scanning={scan.addonActive}
            loaded={scan.counts[open.id] ?? 0}
            onApprove={() => approve(open)}
            onAnswer={(c, yes, reply, anyway) => answer(open, c, yes, reply, anyway)}
            onChangePaid={(c) => changePaid(open, c)}
            onMove={(next, opts) => move(open, next, opts)}
            onLoad={() => setScanning({ b: open, mode: "out" })}
            onCheckIn={() => setScanning({ b: open, mode: "in" })}
          />
        </>
      ) : (
        <>
          <AreaBar back="Home" onBack={onHome}>
            <button type="button" onClick={() => setAdding(true)} className={barAction}>
              <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> New booking
            </button>
          </AreaBar>
          <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-black outline-none">
            Bookings
          </h1>

          <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1" role="group" aria-label="Show">
            {(["open", "calendar", "done"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => {
                  setView(v);
                  setDay(null);
                }}
                className={`min-h-10 rounded-lg text-sm font-bold ${view === v ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
              >
                {VIEW_LABEL[v]}
                {v === "open" && openCount > 0 && <span className="tabular-nums"> {openCount}</span>}
              </button>
            ))}
          </div>

          {view === "open" && (
            <div className="space-y-5">
              {openCount > 0 && <WeekStrip week={week} picked={day} onPick={(d) => setDay(d === day ? null : d)} />}
              {day ? (
                <section aria-labelledby="picked-day">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <h2 id="picked-day" className="text-sm font-semibold text-slate-400">
                      {day === today ? "Trips today" : `Trips on ${weekDay(day)}`}
                    </h2>
                    <button type="button" onClick={() => setDay(null)} className="-my-2 flex min-h-11 items-center gap-1 text-sm font-semibold text-yellow-400">
                      <X className="h-4 w-4" aria-hidden /> Show everything
                    </button>
                  </div>
                  <ul className={list}>
                    {week
                      .find((w) => w.d === day)
                      ?.trips.map(({ b, stop }) => <BookingRow key={b.id + stop.kind} b={b} stop={stop} short={shortLine(gearText(toBuy.get(b.id) ?? []), early.get(b.id))} onOpen={() => pick(b)} address />)}
                  </ul>
                  {!week.find((w) => w.d === day)?.trips.length && <p className="rounded-2xl bg-slate-900 px-3.5 py-4 text-sm text-slate-400">No drop-offs or pickups.</p>}
                </section>
              ) : openCount === 0 ? (
                <div className="rounded-2xl bg-slate-900 p-5 text-sm text-slate-300">
                  <p className="text-base font-bold text-white">Nothing to do right now</p>
                  <p className="mt-1">
                    {live
                      ? "New bookings from your site show up here. Got someone on the phone? Tap New booking."
                      : "Go live from Home, then share your site. Bookings show up here."}
                  </p>
                </div>
              ) : (
                groups.map((g) => {
                  const urgent = g.id === "ok" || g.id === "overdue";
                  const shown = all.includes(g.id) || g.items.length <= SHOWN + 1 ? g.items : g.items.slice(0, SHOWN);
                  return (
                    <section key={g.id} aria-labelledby={`g-${g.id}`}>
                      <h2 id={`g-${g.id}`} className={`mb-1.5 text-sm font-semibold ${urgent ? "text-amber-300" : "text-slate-400"}`}>
                        {g.title} <span className="tabular-nums">{g.items.length}</span>
                      </h2>
                      <ul className={list}>
                        {shown.map((b) => (
                          <BookingRow
                            key={b.id}
                            b={b}
                            stop={nextStop(b)}
                            group={g.id}
                            short={shortLine(gearText(toBuy.get(b.id) ?? []), early.get(b.id))}
                            shorts={needsOk(b) ? shortsFor(b, use) : null}
                            dated={g.id !== "today" && g.id !== "tomorrow"}
                            address={g.id === "overdue" || g.id === "today" || g.id === "tomorrow"}
                            onOpen={() => pick(b)}
                          />
                        ))}
                        {shown.length < g.items.length && (
                          <li>
                            <button type="button" onClick={() => setAll((l) => [...l, g.id])} className={moreBtn}>
                              Show all {g.items.length}
                            </button>
                          </li>
                        )}
                      </ul>
                    </section>
                  );
                })
              )}
            </div>
          )}

          {view === "calendar" && <ScheduleCard bookings={bookings} editable={false} onEdit={onSchedule} onOpen={pick} />}

          {view === "done" && (
            <div className="space-y-4">
              {booked > 0 && (
                <p className="text-sm text-slate-300">
                  <b className="text-lg font-black tabular-nums text-white">{formatCents(booked)}</b> booked so far, including what&apos;s still to do.
                </p>
              )}
              {past.length > 8 && (
                <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name, email or address" aria-label="Find a past booking" className={search} />
              )}
              {pastHits.length ? (
                <ul className={list}>
                  {pastHits.slice(0, pastShown).map((b) => {
                    const ended = b.status === "returned" ? b.returned_at : b.cancelled_at;
                    return (
                      <li key={b.id}>
                        <button type="button" onClick={() => pick(b)} className={row}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold">{b.customer_name}</span>
                            <span className="block truncate text-sm text-slate-400">
                              {b.status === "returned" ? "Picked up" : "Cancelled"}
                              {ended ? ` ${shortDay(ended.slice(0, 10))}` : ""}
                            </span>
                          </span>
                          <span className={`shrink-0 text-sm tabular-nums ${b.status === "cancelled" ? "text-slate-500 line-through" : "text-slate-300"}`}>{formatCents(b.price_cents)}</span>
                          <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                  {pastHits.length > pastShown && (
                    <li>
                      <button type="button" onClick={() => setPastShown((n) => n + 40)} className={moreBtn}>
                        Show more
                      </button>
                    </li>
                  )}
                </ul>
              ) : (
                <p className="rounded-2xl bg-slate-900 px-3.5 py-4 text-sm text-slate-400">{q ? "No past booking matches that." : "Finished and cancelled bookings go here."}</p>
              )}
            </div>
          )}
        </>
      )}

      {toast && (
        <p
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-slate-950 shadow-xl"
          role="status"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden /> {toast}
        </p>
      )}
      {adding && (
        <NewBookingSheet
          packages={packages}
          timeWindows={timeWindows}
          paysOnline={paysOnline}
          use={use}
          onClose={() => setAdding(false)}
          onBooked={(nb, payLink) => {
            setAdding(false);
            setBookings((l) => [nb, ...l]);
            setView("open");
            setDay(null);
            setToast(`Booked ${nb.customer_name}. We emailed them a link to sign${payLink ? " and pay" : ""}.`);
            refreshUse();
          }}
        />
      )}
      {scanning && (
        <DispatchScanner
          mode={scanning.mode}
          bookingId={scanning.b.id}
          customer={scanning.b.customer_name}
          onClose={() => {
            // Totes checked in came off the order: refresh the loaded counts
            if (scanning.mode === "in") refreshScan();
            setScanning(null);
          }}
          onProgress={(n) => scanning.mode === "out" && setScan((x) => ({ ...x, counts: { ...x.counts, [scanning.b.id]: n } }))}
        />
      )}
    </div>
  );
}

/** Seven days with a dot per trip: yellow drop-offs, blue pickups, like the calendar. */
function WeekStrip({ week, picked, onPick }: { week: { d: string; trips: { b: { id: string }; stop: Stop }[] }[]; picked: string | null; onPick: (d: string) => void }) {
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 rounded-2xl bg-slate-900 p-1.5" role="group" aria-label="This week">
        {week.map(({ d, trips }, i) => {
          const drops = trips.filter((t) => t.stop.kind === "dropoff").length;
          const picks = trips.length - drops;
          const on = picked === d;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${weekDay(d)}: ${trips.length ? [drops && `${drops} ${drops === 1 ? "drop-off" : "drop-offs"}`, picks && `${picks} ${picks === 1 ? "pickup" : "pickups"}`].filter(Boolean).join(", ") : "nothing"}`}
              onClick={() => onPick(d)}
              className={`flex min-h-16 flex-col items-center justify-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400 ${on ? "bg-slate-700" : "hover:bg-slate-800"}`}
            >
              <span className="text-xs text-slate-400">{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</span>
              <span className={`text-lg font-extrabold leading-tight tabular-nums ${i === 0 ? "text-yellow-400" : trips.length ? "text-white" : "text-slate-500"}`}>{Number(d.slice(8))}</span>
              <span className="mt-0.5 flex h-1.5 gap-0.5" aria-hidden>
                {trips.slice(0, 5).map((t, n) => (
                  <span key={n} className={`h-1.5 w-1.5 rounded-full ${t.stop.kind === "dropoff" ? "bg-yellow-400" : "bg-sky-400"}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex gap-x-4 text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-yellow-400" aria-hidden /> Drop-off
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden /> Pickup
        </span>
      </p>
    </div>
  );
}

/** One line per booking: who, what's next, and when. */
function BookingRow({
  b,
  stop,
  group,
  shorts,
  short,
  dated = false,
  address = false,
  onOpen,
}: {
  b: ToteBusinessBooking;
  stop: Stop | null;
  group?: AgendaGroupId;
  shorts?: string[] | null;
  /** What to do about gear it's short on (shortLine) */
  short?: string;
  /** Show the date (the heading doesn't say it) */
  dated?: boolean;
  /** Show the street */
  address?: boolean;
  onOpen: () => void;
}) {
  const packed = stop?.kind === "pickup" && isPacked(b);
  const change = asksChange(b) ? b.changes!.find((c) => c.status === "open") : null;
  const what =
    group === "waiting"
      ? stop?.date
        ? "Needs their address"
        : "Needs their move details"
      : change
        ? `Asked for ${describeChange(change).charAt(0).toLowerCase()}${describeChange(change).slice(1)}`
        : group === "ok" || group === "new"
        ? `${b.tote_count} totes, ${b.package_name}`
        : `${stop?.kind === "pickup" ? "Pick up" : "Drop off"} ${b.tote_count} totes${stop?.window ? `, ${stop.window}` : ""}`;
  const extra = shorts?.length ? shorts.join(". ") : shorts ? "Totes fit now" : packed ? "Packed and ready for you" : address ? stop?.address : null;
  const due = group !== "ok" && b.payment_status !== "paid" && b.payment_status !== "refunded" && b.price_cents > 0;
  const Icon = group === "waiting" || group === "ok" ? CircleHelp : group === "new" ? PackageOpen : stop?.kind === "pickup" ? PackageCheck : Truck;
  return (
    <li>
      <button type="button" onClick={onOpen} className={row}>
        <Icon className={`h-5 w-5 shrink-0 ${group === "waiting" ? "text-slate-500" : group === "ok" ? "text-amber-300" : stop?.kind === "pickup" ? "text-sky-400" : "text-yellow-400"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{b.customer_name}</span>
          <span className={`block text-sm text-slate-300 ${change ? "" : "truncate"}`}>{what}</span>
          {extra && <span className={`block text-sm ${shorts?.length || packed ? "text-amber-300" : shorts ? "text-emerald-300" : "truncate text-slate-400"}`}>{extra}</span>}
          {short && <span className="block text-sm text-amber-300">{short}</span>}
        </span>
        <span className="shrink-0 text-right text-sm tabular-nums">
          {dated && stop?.date && <span className={`block ${group === "overdue" ? "font-semibold text-amber-300" : "text-slate-300"}`}>{weekDay(stop.date)}</span>}
          {due && <span className="block text-slate-400">{formatCents(b.price_cents)} due</span>}
        </span>
        <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
      </button>
    </li>
  );
}
