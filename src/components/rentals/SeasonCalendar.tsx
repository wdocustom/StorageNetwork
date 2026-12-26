import { AUDIENCES } from "@/lib/max-audiences";

// Who MAX with Marketing looks for, and when each group is busiest. From the
// audiences the finder works from (src/lib/max-audiences.ts).

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHOW = ["box_seekers", "under_contract", "lease_ending", "college_moves", "military_pcs", "renovating", "seasonal_homes"];

export default function SeasonCalendar({ month }: { /** 1 to 12 */ month: number }) {
  const rows = AUDIENCES.filter((a) => SHOW.includes(a.key));
  const always = AUDIENCES.filter((a) => !a.peakMonths.length && !a.sensitive);
  return (
    <div className="rounded-3xl bg-white/[0.06] p-5 ring-1 ring-white/10 sm:p-8">
      <div className="hidden grid-cols-[250px_1fr] gap-6 pb-2 sm:grid" aria-hidden>
        <span />
        <Months month={month} />
      </div>
      <ul className="space-y-4 sm:space-y-2.5">
        {rows.map((a) => (
          <li key={a.key} className="grid gap-1.5 sm:grid-cols-[250px_1fr] sm:items-center sm:gap-6">
            <span className="text-lg font-bold leading-snug">
              {a.label}
              <span className="sr-only">, busiest in {a.peakMonths.map((m) => MONTHS[m - 1]).join(", ")}</span>
            </span>
            <span className="grid grid-cols-12 gap-1" aria-hidden>
              {MONTHS.map((m, i) => (
                <span key={m} className={`h-6 rounded-[5px] ${a.peakMonths.includes(i + 1) ? "bg-[#FFC42E]" : "bg-white/10"}`} />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <div className="pt-2 sm:hidden" aria-hidden>
        <Months month={month} />
      </div>
      <p className="mt-6 border-t border-white/15 pt-5 text-lg leading-relaxed text-[#C3CEDD]">
        <strong className="text-white">And all year:</strong> {always.slice(0, 6).map((a) => a.label.toLowerCase()).join(", ")} and more.
      </p>
    </div>
  );
}

function Months({ month }: { month: number }) {
  return (
    <span className="grid grid-cols-12 gap-1 text-center text-sm font-bold">
      {MONTHS.map((m, i) => (
        <span key={m} className={i + 1 === month ? "rounded-[5px] bg-white text-[#0E1A2B]" : "text-[#C3CEDD]"}>
          {m[0]}
        </span>
      ))}
    </span>
  );
}
