"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, Loader2, Video, X } from "lucide-react";

import { bookLaunchCall, getLaunchCallSlots, getMyLaunchCall, type LaunchCall } from "@/app/actions/tote-launch-call";

// "Book a launch call" on the dashboard home: a 15-minute Google Meet with
// the owner of Storage Network. Shown until the business has its first
// booking (or the owner hides it); once booked it shows the time instead.

const HIDE_KEY = "sn-launch-call-hidden";

function nextWeekdays(n: number): string[] {
  const out: string[] = [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  while (out.length < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const dayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  return {
    dow: d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    md: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
  };
};

const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

export default function LaunchCallCard({ show }: { show: boolean }) {
  const [call, setCall] = useState<LaunchCall | null | undefined>(undefined);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [days] = useState(() => nextWeekdays(8));
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(HIDE_KEY) === "1");
    } catch {
      /* storage blocked */
    }
    getMyLaunchCall()
      .then(setCall)
      .catch(() => setCall(null));
  }, []);

  useEffect(() => {
    if (!date) return;
    let live = true;
    setSlots(null);
    setTime(null);
    getLaunchCallSlots(date)
      .then((s) => live && setSlots(s))
      .catch(() => live && setSlots([]));
    return () => {
      live = false;
    };
  }, [date]);

  const hide = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(HIDE_KEY, "1");
    } catch {
      /* storage blocked */
    }
  };

  const book = async () => {
    if (!date || !time) return;
    setBusy(true);
    setError(null);
    const res = await bookLaunchCall({ date, time, notes }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    setBusy(false);
    if (res.ok) {
      setCall(res.call);
      setOpen(false);
    } else {
      setError(res.error);
      if (date) getLaunchCallSlots(date).then(setSlots).catch(() => {});
    }
  };

  if (call === undefined) return null;

  if (call) {
    const d = dayLabel(call.date);
    return (
      <section data-tour="launchcall" className="flex items-center gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/5 px-4 py-3">
        <CalendarCheck className="h-5 w-5 shrink-0 text-emerald-300" />
        <p className="text-sm">
          <b>Launch call booked:</b> {d.dow} {d.md}, {timeLabel(call.time)} CT.{" "}
          <span className="text-slate-400">The Google Meet link comes by email.</span>
        </p>
      </section>
    );
  }

  if (!show || hidden) return null;

  return (
    <section data-tour="launchcall" className="rounded-2xl border border-yellow-400/30 bg-yellow-400/[0.06] p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
          <Video className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold leading-snug">Launch it with us on a 15-minute call</p>
          <p className="mt-0.5 text-sm text-slate-300">Book a Google Meet with the owner of Storage Network. We&apos;ll set up your site together and get you ready for your first booking.</p>
        </div>
        <button type="button" onClick={hide} aria-label="Hide" className="-m-1 rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setDate(days[0]);
          }}
          className="mt-3 w-full rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 sm:w-auto"
        >
          Pick a time
        </button>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-xs font-bold text-slate-400">Day</p>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {days.map((d) => {
                const l = dayLabel(d);
                const on = d === date;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDate(d)}
                    aria-pressed={on}
                    className={`flex shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-sm ${
                      on ? "border-yellow-400 bg-yellow-400 text-slate-950" : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
                    }`}
                  >
                    <span className="text-xs font-semibold">{l.dow}</span>
                    <span className="font-bold">{l.md}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-bold text-slate-400">Time (Central)</p>
            {slots === null ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
            ) : slots.length === 0 ? (
              <p className="text-sm text-slate-400">That day is full. Try another.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
                {slots.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTime(t)}
                    aria-pressed={t === time}
                    className={`rounded-lg border px-2 py-2 text-sm font-semibold ${
                      t === time ? "border-yellow-400 bg-yellow-400 text-slate-950" : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
                    }`}
                  >
                    {timeLabel(t)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="block">
            <span className="mb-2 block text-xs font-bold text-slate-400">Anything you want help with? (optional)</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={1000}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none"
              placeholder="Pricing, Stripe, getting first customers…"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={book}
              disabled={!time || busy}
              className="flex items-center gap-2 rounded-xl bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {time && date ? `Book ${dayLabel(date).dow} at ${timeLabel(time)}` : "Book call"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-400 hover:text-white">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
