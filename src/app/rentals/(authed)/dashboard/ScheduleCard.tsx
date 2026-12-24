"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Truck, X } from "lucide-react";
import { addMyBlockedDates, deleteMyBlockedDates, getMySchedule, saveMyClosedWeekdays, type MySchedule } from "@/app/actions/tote-ops";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { WEEKDAYS, WEEKDAY_NAMES, closedReason } from "@/lib/tote-schedule";

// A month of confirmed drop-offs and pickups next to the days the business
// is closed. In Settings it edits availability; in Bookings it's read-only
// with a link over to edit.

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const longDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Confirmed work on the calendar: drop-offs for confirmed bookings, pickups for confirmed or delivered. */
function workByDay(bookings: ToteBusinessBooking[]) {
  const out = new Map<string, { drop: ToteBusinessBooking[]; pick: ToteBusinessBooking[] }>();
  const at = (d: string) => out.get(d) ?? (out.set(d, { drop: [], pick: [] }), out.get(d)!);
  for (const b of bookings) {
    if (b.status === "confirmed" && b.delivery_date) at(b.delivery_date).drop.push(b);
    if ((b.status === "confirmed" || b.status === "delivered") && b.pickup_date) at(b.pickup_date).pick.push(b);
  }
  return out;
}

export default function ScheduleCard({ bookings, editable, onEdit, onOpen, onClosedDays }: { bookings: ToteBusinessBooking[]; editable: boolean; onEdit?: () => void; /** Open one booking */ onOpen?: (b: ToteBusinessBooking) => void; onClosedDays?: (days: number[]) => void }) {
  const [sched, setSched] = useState<MySchedule | null>(null);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState({ start: "", end: "", note: "" });

  useEffect(() => {
    getMySchedule()
      .then(setSched)
      .catch(() => setSched({ closedWeekdays: [], blocks: [] }));
  }, []);

  const work = useMemo(() => workByDay(bookings), [bookings]);
  const today = iso(new Date());

  const cells = useMemo(() => {
    const first = month.getDay();
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => iso(new Date(month.getFullYear(), month.getMonth(), i + 1)))];
  }, [month]);

  const toggleWeekday = async (d: number) => {
    if (!sched) return;
    const next = sched.closedWeekdays.includes(d) ? sched.closedWeekdays.filter((x) => x !== d) : [...sched.closedWeekdays, d];
    setBusy(`wd${d}`);
    setError("");
    const res = await saveMyClosedWeekdays(next).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else {
      setSched({ ...sched, closedWeekdays: res.closedWeekdays });
      onClosedDays?.(res.closedWeekdays);
    }
  };

  const block = async (start: string, end: string, note: string) => {
    if (!sched) return false;
    setBusy("block");
    setError("");
    const res = await addMyBlockedDates({ start, end, note }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setSched({ ...sched, blocks: [...sched.blocks, res.block].sort((a, b) => a.start_date.localeCompare(b.start_date)) });
    return true;
  };

  const unblock = async (id: string) => {
    if (!sched) return;
    setBusy(id);
    setError("");
    const res = await deleteMyBlockedDates(id).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setSched({ ...sched, blocks: sched.blocks.filter((b) => b.id !== id) });
  };

  const closed = sched?.closedWeekdays ?? [];
  const blocks = sched?.blocks ?? [];
  const pickedWork = picked ? work.get(picked) : undefined;
  const pickedReason = picked ? closedReason(picked, closed, blocks) : null;
  const pickedBlock = picked ? blocks.find((b) => b.start_date <= picked && picked <= b.end_date) : undefined;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      {editable && (
        <div className="mb-5 border-b border-slate-800 pb-5">
          <div>
            <p className="text-sm font-bold">Days you deliver and pick up</p>
            <div className="mt-2 grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((w, i) => {
                const open = !closed.includes(i);
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => toggleWeekday(i)}
                    disabled={!sched || busy === `wd${i}`}
                    aria-pressed={open}
                    aria-label={`${WEEKDAY_NAMES[i]}: ${open ? "open" : "closed"}`}
                    className={`min-h-11 rounded-lg text-sm font-bold disabled:opacity-60 ${open ? "bg-yellow-400 text-slate-950" : "bg-slate-800 text-slate-500 line-through"}`}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-2 text-sm text-slate-400">Tap a day to close it every week. Tap a date below to block just that one.</p>
        </div>
      )}
      <div className="flex items-center gap-2">
        <h2 className="mr-auto text-base font-extrabold">{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
        <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center" role="grid" aria-label="Schedule">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={`pb-1 text-[11px] font-bold ${closed.includes(i) ? "text-slate-600 line-through" : "text-slate-400"}`}>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const w = work.get(d);
          const off = closedReason(d, closed, blocks);
          const past = d < today;
          const on = picked === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setPicked(on ? null : d)}
              aria-pressed={on}
              aria-label={`${longDay(d)}${off ? `, ${off}` : ""}${w?.drop.length ? `, ${w.drop.length} drop-off` : ""}${w?.pick.length ? `, ${w.pick.length} pickup` : ""}`}
              className={`relative flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-bold transition-colors ${
                on ? "ring-2 ring-yellow-400" : ""
              } ${off ? "bg-[repeating-linear-gradient(135deg,rgba(148,163,184,0.12)_0_4px,transparent_4px_8px)] text-slate-500" : "bg-slate-950/40 hover:bg-slate-800"} ${
                past ? "opacity-40" : ""
              } ${d === today ? "text-yellow-400" : ""}`}
            >
              {Number(d.slice(8))}
              {(w?.drop.length || w?.pick.length) && (
                <span className="mt-0.5 flex gap-0.5" aria-hidden>
                  {w.drop.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />}
                  {w.pick.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-yellow-400" /> Drop-off</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-400" /> Pickup</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[repeating-linear-gradient(135deg,rgba(148,163,184,0.35)_0_2px,transparent_2px_4px)]" /> Closed</span>
      </p>

      {picked && (
        <div className="mt-3 rounded-xl bg-slate-950/60 p-3">
          <div className="flex items-start gap-2">
            <p className="mr-auto font-bold">{longDay(picked)}</p>
            <button type="button" aria-label="Close" onClick={() => setPicked(null)} className="-m-1 p-1 text-slate-500 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {pickedReason && <p className="mt-0.5 text-sm text-slate-400">{pickedReason}</p>}
          {!pickedWork?.drop.length && !pickedWork?.pick.length ? (
            <p className="mt-1 text-sm text-slate-400">No confirmed drop-offs or pickups.</p>
          ) : (
            <ul className="mt-1 text-sm">
              {[...(pickedWork?.drop ?? []).map((b) => ({ b, drop: true })), ...(pickedWork?.pick ?? []).map((b) => ({ b, drop: false }))].map(({ b, drop }) => {
                const line = (
                  <>
                    <Truck className={`h-4 w-4 shrink-0 ${drop ? "text-yellow-400" : "-scale-x-100 text-sky-400"}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{b.customer_name}</span>
                      <span className="block text-slate-400">
                        {drop ? "Drop off" : "Pick up"} {b.tote_count} totes{(drop ? b.delivery_window : b.pickup_window) ? `, ${drop ? b.delivery_window : b.pickup_window}` : ""}
                      </span>
                    </span>
                    {onOpen && <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />}
                  </>
                );
                return (
                  <li key={(drop ? "d" : "p") + b.id}>
                    {onOpen ? (
                      <button type="button" onClick={() => onOpen(b)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-800">
                        {line}
                      </button>
                    ) : (
                      <span className="flex items-center gap-3 py-2">{line}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {editable && picked >= today && (
            <div className="mt-3">
              {pickedBlock ? (
                <button
                  type="button"
                  onClick={() => unblock(pickedBlock.id)}
                  disabled={busy === pickedBlock.id}
                  className="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold hover:bg-slate-700 disabled:opacity-60"
                >
                  {busy === pickedBlock.id && <Loader2 className="h-4 w-4 animate-spin" />}
                  {pickedBlock.start_date === pickedBlock.end_date ? "Open this day" : `Open ${shortDay(pickedBlock.start_date)} – ${shortDay(pickedBlock.end_date)}`}
                </button>
              ) : (
                !closed.includes(new Date(`${picked}T12:00:00Z`).getUTCDay()) && (
                  <button
                    type="button"
                    onClick={() => block(picked, picked, "")}
                    disabled={busy === "block"}
                    className="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold hover:bg-slate-700 disabled:opacity-60"
                  >
                    {busy === "block" && <Loader2 className="h-4 w-4 animate-spin" />} Block this day
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}

      {!editable && onEdit && (
        <button type="button" onClick={onEdit} className="mt-3 text-sm font-semibold text-yellow-400 hover:underline">
          Set your days off and block dates
        </button>
      )}

      {editable && (
        <div className="mt-5 space-y-5 border-t border-slate-800 pt-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await block(range.start, range.end || range.start, range.note)) setRange({ start: "", end: "", note: "" });
            }}
          >
            <p className="text-sm font-bold">Block several days</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
              <label>
                <span className="sr-only">From</span>
                <input type="date" required min={today} value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} className={input} />
              </label>
              <label>
                <span className="sr-only">Through</span>
                <input type="date" min={range.start || today} value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} className={input} />
              </label>
              <input value={range.note} onChange={(e) => setRange({ ...range, note: e.target.value })} maxLength={80} placeholder="Note (vacation, holiday…)" className={input} aria-label="Note" />
              <button type="submit" disabled={busy === "block"} className="flex items-center justify-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
                {busy === "block" && <Loader2 className="h-4 w-4 animate-spin" />} Block
              </button>
            </div>
          </form>

          {blocks.length > 0 && (
            <ul className="space-y-1.5">
              {blocks.map((b) => (
                <li key={b.id} className="flex items-center gap-2 rounded-lg bg-slate-950/50 px-3 py-2 text-sm">
                  <span className="font-bold">{b.start_date === b.end_date ? shortDay(b.start_date) : `${shortDay(b.start_date)} – ${shortDay(b.end_date)}`}</span>
                  {b.note && <span className="truncate text-slate-400">{b.note}</span>}
                  <button type="button" onClick={() => unblock(b.id)} disabled={busy === b.id} aria-label="Remove" className="ml-auto p-1 text-slate-500 hover:text-red-400">
                    {busy === b.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-slate-500">Customers can&apos;t pick a closed day for drop-off or pickup. Bookings you already have stay put.</p>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-400" role="alert">{error}</p>}
    </section>
  );
}
