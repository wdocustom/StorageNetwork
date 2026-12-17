"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { closedReason, type BlockedRange } from "@/lib/tote-schedule";
import { addDays } from "@/lib/tote-move-details";

// ═══════════════════════════════════════════════════════════════════════════
// The drop-off day picker on the booking page. A day is greyed out when the
// business can't drop off then, can't pick up on the day the rental ends,
// or doesn't have enough totes free on some day in between.
// ═══════════════════════════════════════════════════════════════════════════

const WD = ["S", "M", "T", "W", "T", "F", "S"];
const monthOf = (d: string) => d.slice(0, 7);
const monthLabel = (ym: string) =>
  new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const nextMonth = (ym: string, n: number) => {
  const d = new Date(`${ym}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const inRanges = (day: string, ranges: BlockedRange[]) => ranges.some((r) => r.start_date <= day && day <= r.end_date);
const overlaps = (from: string, to: string, ranges: BlockedRange[]) => ranges.some((r) => r.start_date <= to && from <= r.end_date);

export function dropoffProblem(
  day: string,
  o: { earliest: string; durationDays: number; closedWeekdays: number[]; blocks: BlockedRange[]; full: BlockedRange[] },
): string | null {
  if (day < o.earliest) return "Too soon";
  if (day > addDays(o.earliest, 365)) return "Too far ahead";
  if (closedReason(day, o.closedWeekdays, o.blocks)) return "Closed";
  const pickup = addDays(day, o.durationDays);
  if (closedReason(pickup, o.closedWeekdays, o.blocks)) return "Pickup day closed";
  if (overlaps(day, pickup, o.full)) return "Booked up";
  return null;
}

export default function DropoffCalendar({
  value,
  onChange,
  earliest,
  durationDays,
  closedWeekdays,
  blocks,
  full,
}: {
  value: string;
  onChange: (day: string) => void;
  /** First day they can book, YYYY-MM-DD */
  earliest: string;
  durationDays: number;
  closedWeekdays: number[];
  blocks: BlockedRange[];
  /** Days without enough totes free */
  full: BlockedRange[];
}) {
  const first = monthOf(earliest);
  const last = monthOf(addDays(earliest, 365));
  const [month, setMonth] = useState(monthOf(value || earliest));
  const pickup = value ? addDays(value, durationDays) : "";

  const cells = useMemo(() => {
    const start = `${month}-01`;
    const lead = new Date(`${start}T12:00:00Z`).getUTCDay();
    const out: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = start; monthOf(d) === month; d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);
  const opts = { earliest, durationDays, closedWeekdays, blocks, full };

  return (
    <div className="max-w-sm rounded-2xl bg-white p-4 ring-1 ring-[#DCE2EA]">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMonth(nextMonth(month, -1))}
          disabled={month <= first}
          aria-label="Previous month"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F2F4F7] disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <p className="font-extrabold" aria-live="polite">
          {monthLabel(month)}
        </p>
        <button
          type="button"
          onClick={() => setMonth(nextMonth(month, 1))}
          disabled={month >= last}
          aria-label="Next month"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F2F4F7] disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`Drop-off days in ${monthLabel(month)}`}>
        {WD.map((w, i) => (
          <span key={i} className="pb-1 text-xs font-bold text-[#8593A6]" aria-hidden>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const problem = dropoffProblem(d, opts);
          const on = d === value;
          const between = !!value && d > value && d <= pickup;
          const isPickup = d === pickup;
          const n = Number(d.slice(8));
          return (
            <button
              type="button"
              key={d}
              disabled={!!problem}
              onClick={() => onChange(d)}
              aria-pressed={on}
              aria-label={`${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}${
                problem ? `, unavailable (${problem.toLowerCase()})` : ""
              }${isPickup ? ", pickup day" : ""}`}
              title={problem ?? undefined}
              className={`relative flex h-10 items-center justify-center rounded-lg text-[15px] font-semibold tabular-nums transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/25 ${
                on
                  ? "bg-[#0E1A2B] text-white"
                  : problem
                    ? `cursor-not-allowed text-[#B4BFCD] ${problem === "Booked up" && !inRanges(d, blocks) ? "line-through" : ""}`
                    : between
                      ? "bg-[#E9EEF5] text-[#0E1A2B] hover:bg-[#DCE2EA]"
                      : "text-[#0E1A2B] hover:bg-[#F2F4F7]"
              } ${isPickup && !on ? "ring-2 ring-inset ring-[#0E1A2B]" : ""}`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-[#56657B]">
        {value ? "Pickup is the outlined day. Greyed-out days aren't available." : "Greyed-out days aren't available."}
      </p>
    </div>
  );
}
