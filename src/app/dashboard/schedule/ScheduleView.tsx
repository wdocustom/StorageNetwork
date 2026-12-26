"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Schedule: when customers can book, on one calendar.
//
//   the first day a customer can pick right now
//   a month, with jobs and days off marked; tap a day to change it
//   time off
//   the usual week, how much notice, and the two switches
//
// Every change saves as it's made and is undone on screen if it fails.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { addTimeOff, removeTimeOff, saveScheduleSettings, setDay, type ScheduleSettings } from "@/app/actions/schedule";
import { Group, SwitchRow } from "@/components/dashboard/settings/kit";
import { Busy, Card, ErrorNote, inputCls, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { dayBlocks, firstOpenDay } from "@/lib/install-slots";
import { addMonths, monthGrid, WEEK, weekLine, type ScheduleData, type ScheduleJob } from "@/lib/schedule";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";
const OFFLINE = "That didn't save. Check your connection and try again.";
const NOTICE = [1, 2, 3, 5, 7, 14];
const FULL: Record<string, string> = { Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday" };

const fmt = (key: string, o: Intl.DateTimeFormatOptions) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const long = (key: string) => fmt(key, { weekday: "long", month: "long", day: "numeric" });
const short = (key: string) => fmt(key, { weekday: "short", month: "short", day: "numeric" });
const range = (a: string, b: string) => (a === b ? short(a) : `${short(a)} to ${short(b)}`);
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const jobsWord = (n: number) => `${n} ${n === 1 ? "job" : "jobs"}`;

type Save = () => Promise<{ success: boolean; error?: string }>;

export default function ScheduleView({ data, today }: { data: ScheduleData; today: string }) {
  const [s, setS] = useState(data);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: string; text: string } | null>(null);

  const rules = useMemo(() => ({ leadTimeDays: s.noticeDays, workingDays: s.workingDays, blackouts: s.timeOff, blocks: s.days }), [s]);
  const first = useMemo(() => firstOpenDay(rules, today), [rules, today]);
  const jobsOn = useMemo(() => {
    const map = new Map<string, ScheduleJob[]>();
    for (const j of s.jobs) map.set(j.date, [...(map.get(j.date) ?? []), j]);
    return map;
  }, [s.jobs]);

  /** Show it now, save it, and put it back if that fails */
  async function change(at: string, patch: Partial<ScheduleData>, save: Save) {
    const before = s;
    setS({ ...s, ...patch });
    setBusy(true);
    setError(null);
    const r = await save().catch(() => ({ success: false, error: OFFLINE }));
    setBusy(false);
    if (!r.success) {
      setS(before);
      setError({ at, text: r.error ?? OFFLINE });
    }
  }
  const settings = (at: string, patch: Partial<ScheduleData>, input: ScheduleSettings) => change(at, patch, () => saveScheduleSettings(input));
  const problem = (at: string) => error?.at === at && <ErrorNote>{error.text}</ErrorNote>;

  function changeDay(date: string, open: { morning: boolean; afternoon: boolean }) {
    const usual = s.workingDays.includes(WEEK[new Date(`${date}T12:00:00Z`).getUTCDay()]);
    const same = open.morning === usual && open.afternoon === usual;
    const next = { ...s.days };
    if (same) delete next[date];
    else next[date] = open;
    change("day", { days: next }, () => setDay(date, same ? null : open));
  }

  const pickedOff = picked ? s.timeOff.find((t) => picked >= t.start_date && picked <= t.end_date) : undefined;
  const turn = (n: number) => {
    setMonth(addMonths(month, n));
    setPicked(null);
  };
  const last = addMonths(today.slice(0, 7), 12);

  return (
    <>
      <section aria-live="polite" className="px-1 pb-1">
        {!s.customersPick ? (
          <>
            <p className="text-2xl font-extrabold text-white">You set every date</p>
            <p className="mt-1 text-slate-300">Customers can&apos;t pick a day online. They wait to hear from you after they book.</p>
          </>
        ) : first ? (
          <>
            <p className="text-slate-300">The first day customers can pick</p>
            <p className="text-2xl font-extrabold text-white">{long(first)}</p>
          </>
        ) : (
          <>
            <p className="text-2xl font-extrabold text-yellow-300">No open days</p>
            <p className="mt-1 text-slate-300">Customers can&apos;t pick a date for the next six months. Open some days below.</p>
          </>
        )}
      </section>

      <section aria-label="Calendar" className="rounded-2xl bg-slate-900 p-2 pb-4 sm:p-4">
        <div className="mb-1 flex items-center justify-between">
          <button type="button" aria-label="Month before" disabled={month <= today.slice(0, 7)} onClick={() => turn(-1)} className={`flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 disabled:opacity-25 ${focus}`}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <h2 className="text-lg font-extrabold text-white" aria-live="polite">
            {fmt(`${month}-01`, { month: "long", year: "numeric" })}
          </h2>
          <button type="button" aria-label="Month after" disabled={month >= last} onClick={() => turn(1)} className={`flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 disabled:opacity-25 ${focus}`}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {WEEK.map((d) => (
            <span key={d} aria-hidden className="pb-1 text-center text-sm font-semibold text-slate-400">
              {d}
            </span>
          ))}
          {monthGrid(month, today).map((date, i) =>
            date ? (
              <Day key={date} date={date} today={today} picked={date === picked} open={dayBlocks(date, rules)} jobs={jobsOn.get(date)?.length ?? 0} onPick={() => setPicked(date === picked ? null : date)} />
            ) : (
              <span key={`x${i}`} />
            )
          )}
        </div>
        <ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-slate-300">
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-4 w-4 rounded bg-slate-700" /> Open
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-4 w-4 rounded ring-1 ring-inset ring-slate-700" /> Off
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="flex h-4 min-w-4 items-center justify-center rounded-full bg-yellow-400 px-1 text-xs font-extrabold text-slate-950">1</span> Jobs booked
          </li>
        </ul>
      </section>

      {picked ? (
        <Card title={long(picked)} action={<CloseButton label="Close this day" onClick={() => setPicked(null)} />}>
          <div className="space-y-3">
            {(jobsOn.get(picked) ?? []).length > 0 && (
              <ul className="-mx-1 space-y-1">
                {jobsOn.get(picked)!.map((j) => (
                  <li key={j.id}>
                    <Link href={`/dashboard/leads/${j.id}`} className={`flex min-h-12 items-center gap-3 rounded-xl bg-slate-800 px-3.5 py-2 hover:bg-slate-700 ${focus}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-white">{j.name}</span>
                        <span className="block truncate text-sm text-slate-300">
                          {[j.city, j.time ?? "no time picked"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {pickedOff ? (
              <>
                <p className="text-slate-300">
                  You&apos;re off {range(pickedOff.start_date, pickedOff.end_date)}
                  {pickedOff.reason ? `: ${pickedOff.reason}` : ""}.
                </p>
                <button type="button" disabled={busy} className={secondaryBtn} onClick={() => change("day", { timeOff: s.timeOff.filter((t) => t.id !== pickedOff.id) }, () => removeTimeOff(pickedOff.id))}>
                  {pickedOff.start_date === pickedOff.end_date ? "Remove this day off" : "Remove this time off"}
                </button>
              </>
            ) : (
              <DayChoices open={dayBlocks(picked, rules)} busy={busy} onChange={(open) => changeDay(picked, open)} booked={(jobsOn.get(picked) ?? []).length} />
            )}
            {problem("day")}
          </div>
        </Card>
      ) : (
        <p className="px-1 text-sm text-slate-400">Tap a day to see its jobs, close it, or open just the morning or afternoon.</p>
      )}

      <TimeOffCard s={s} today={today} busy={busy} onAdded={(t) => setS((v) => ({ ...v, timeOff: [...v.timeOff, t].sort((a, b) => a.start_date.localeCompare(b.start_date)) }))} onRemove={(id) => change("off", { timeOff: s.timeOff.filter((t) => t.id !== id) }, () => removeTimeOff(id))} problem={problem("off")} />

      <Card title="Your usual week">
        <p className="text-slate-300">You work {weekLine(s.workingDays)}.</p>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {WEEK.map((d) => {
            const on = s.workingDays.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={FULL[d]}
                disabled={busy}
                onClick={() => {
                  const next = WEEK.filter((x) => (x === d ? !on : s.workingDays.includes(x)));
                  if (next.length === 0) return setError({ at: "week", text: "Keep at least one work day. To stop for a while, add time off." });
                  settings("week", { workingDays: next }, { workingDays: next });
                }}
                className={`min-h-12 rounded-xl text-sm font-bold ${focus} ${on ? "bg-yellow-400 text-slate-950" : "bg-slate-800 text-slate-400"}`}
              >
                {d}
              </button>
            );
          })}
        </div>
        <div className="mt-3 empty:hidden">{problem("week")}</div>
      </Card>

      <Card title="Notice you need">
        <label className="block">
          <span className="mb-2 block text-slate-300">The soonest a customer can book after today. Jobs with wheels always get at least 3 days.</span>
          <select
            value={s.noticeDays}
            disabled={busy}
            onChange={(e) => {
              const n = Number(e.target.value);
              settings("notice", { noticeDays: n }, { noticeDays: n });
            }}
            className={`${inputCls} font-semibold`}
          >
            {(NOTICE.includes(s.noticeDays) ? NOTICE : [...NOTICE, s.noticeDays].sort((a, b) => a - b)).map((n) => (
              <option key={n} value={n}>
                {days(n)}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-3 empty:hidden">{problem("notice")}</div>
      </Card>

      <Group title="Booking">
        <SwitchRow
          title="Customers pick their date"
          detail={s.customersPick ? "They choose from your open days and can move it until 48 hours before." : "Off. You'll need to set a date with each customer."}
          on={s.customersPick}
          busy={busy}
          onChange={(v) => settings("switch", { customersPick: v }, { customersPick: v })}
        />
        <SwitchRow
          title="Keep the quotes you send"
          detail={s.takingJobs ? "Turn this off to have another installer nearby do the jobs you quote." : "Off. Your quotes go to another installer nearby when there is one. Customers can still find you by ZIP code."}
          on={s.takingJobs}
          busy={busy}
          onChange={(v) => settings("switch", { takingJobs: v }, { takingJobs: v })}
        />
      </Group>
      {problem("switch")}
    </>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`-mr-2 flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white ${focus}`}>
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
}

function Day({ date, today, picked, open, jobs, onPick }: { date: string; today: string; picked: boolean; open: { morning: boolean; afternoon: boolean }; jobs: number; onPick: () => void }) {
  const past = date < today;
  const half = open.morning !== open.afternoon;
  const off = !open.morning && !open.afternoon;
  const state = past ? "past" : off ? "off" : half ? `open ${open.morning ? "in the morning" : "in the afternoon"}` : "open";
  return (
    <button
      type="button"
      disabled={past}
      aria-pressed={picked}
      aria-current={date === today ? "date" : undefined}
      aria-label={`${long(date)}, ${state}${jobs ? `, ${jobsWord(jobs)}` : ""}`}
      onClick={onPick}
      className={`relative flex min-h-14 flex-col items-center justify-start gap-0.5 rounded-xl pt-1.5 ${focus} ${
        past ? "text-slate-600" : off ? "text-slate-400 ring-1 ring-inset ring-slate-800 hover:ring-slate-600" : "bg-slate-800 text-white hover:bg-slate-700"
      } ${picked ? "!ring-2 !ring-inset !ring-yellow-400" : ""}`}
    >
      <span className={`text-base font-bold leading-6 ${date === today ? "underline decoration-yellow-400 decoration-2 underline-offset-4" : ""}`}>{Number(date.slice(8))}</span>
      {jobs > 0 && !past ? (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-yellow-400 px-1 text-sm font-extrabold text-slate-950">{jobs}</span>
      ) : half && !past ? (
        <span className="text-xs font-semibold text-slate-300">{open.morning ? "a.m." : "p.m."}</span>
      ) : null}
    </button>
  );
}

function DayChoices({ open, busy, onChange, booked }: { open: { morning: boolean; afternoon: boolean }; busy: boolean; onChange: (o: { morning: boolean; afternoon: boolean }) => void; booked: number }) {
  const choices = [
    { name: "All day", v: { morning: true, afternoon: true } },
    { name: "Morning only", v: { morning: true, afternoon: false } },
    { name: "Afternoon only", v: { morning: false, afternoon: true } },
    { name: "Off", v: { morning: false, afternoon: false } },
  ];
  return (
    <>
      <fieldset disabled={busy}>
        <legend className="mb-2 text-slate-300">Open to customers</legend>
        <div className="grid grid-cols-2 gap-2">
          {choices.map(({ name, v }) => {
            const on = v.morning === open.morning && v.afternoon === open.afternoon;
            return (
              <button key={name} type="button" aria-pressed={on} onClick={() => !on && onChange(v)} className={`min-h-12 rounded-xl px-2 font-bold ${focus} ${on ? "bg-slate-100 text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}>
                {name}
              </button>
            );
          })}
        </div>
      </fieldset>
      {booked > 0 && !open.morning && !open.afternoon && <p className="text-sm text-slate-300">{booked === 1 ? "The job above stays" : "The jobs above stay"} booked. Open it to change the date.</p>}
    </>
  );
}

function TimeOffCard({ s, today, busy, onAdded, onRemove, problem }: { s: ScheduleData; today: string; busy: boolean; onAdded: (t: ScheduleData["timeOff"][number]) => void; onRemove: (id: string) => void; problem: React.ReactNode }) {
  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const until = end || start;
  const clash = start ? s.jobs.filter((j) => j.date >= start && j.date <= until) : [];

  async function add() {
    if (!start) return setError("Pick the first day you're off.");
    setSaving(true);
    setError(null);
    const r = await addTimeOff(start, until, note).catch(() => ({ success: false as const, error: OFFLINE }));
    setSaving(false);
    if (!r.success) return setError(r.error);
    onAdded(r.timeOff);
    setAdding(false);
    setStart("");
    setEnd("");
    setNote("");
  }

  return (
    <Card title="Time off" action={!adding && s.timeOff.length > 0 ? <button type="button" className={quietBtn} onClick={() => setAdding(true)}>Add</button> : undefined}>
      {s.timeOff.length > 0 && (
        <ul className="divide-y divide-slate-800">
          {s.timeOff.map((t) => (
            <li key={t.id} className="flex min-h-14 items-center gap-2 py-1">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-white">{range(t.start_date, t.end_date)}</span>
                {t.reason && <span className="block truncate text-sm text-slate-400">{t.reason}</span>}
              </span>
              <button type="button" disabled={busy} aria-label={`Remove time off, ${range(t.start_date, t.end_date)}`} onClick={() => onRemove(t.id)} className={`-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50 ${focus}`}>
                <X className="h-5 w-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!adding && s.timeOff.length === 0 && (
        <>
          <p className="mb-3 text-slate-300">Going away? Block the days all at once and customers won&apos;t be able to pick them.</p>
          <button type="button" className={secondaryBtn} onClick={() => setAdding(true)}>
            Add time off
          </button>
        </>
      )}
      {adding && (
        <form
          className="mt-2 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block font-semibold text-slate-200">First day off</span>
              <input
                type="date"
                required
                min={today}
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (end && end < e.target.value) setEnd("");
                }}
                className={`${inputCls} [color-scheme:dark]`}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block font-semibold text-slate-200">Last day off</span>
              <input type="date" min={start || today} value={until} onChange={(e) => setEnd(e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block font-semibold text-slate-200">Note to yourself (optional)</span>
            <input value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} className={inputCls} />
            <span className="mt-1.5 block text-sm text-slate-400">Customers never see it.</span>
          </label>
          {clash.length > 0 && (
            <p className="rounded-xl bg-yellow-400/10 px-3.5 py-3 text-sm text-yellow-200">
              You have {jobsWord(clash.length)} booked then: {clash.map((j) => `${j.name}, ${short(j.date)}`).join("; ")}. {clash.length === 1 ? "It stays" : "They stay"} booked unless you change the date.
            </p>
          )}
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={saving} className={primaryBtn}>
            <Busy on={saving}>Block {start && until > start ? "these days" : "this day"}</Busy>
          </button>
          <button type="button" onClick={() => setAdding(false)} className={secondaryBtn}>
            Cancel
          </button>
        </form>
      )}
      <div className="mt-3 empty:hidden">{problem}</div>
    </Card>
  );
}
