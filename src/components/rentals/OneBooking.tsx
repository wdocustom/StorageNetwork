import { FIT_STEPS, handCounts, todayFor, type FitStage } from "@/lib/rentals-fit";

// One booking, start to finish: each square is something the owner does by
// hand. Counts come from /rentals/fit's steps (src/lib/rentals-fit.ts).

function Squares({ n, on }: { n: number; on: string }) {
  if (!n) return <span className="text-base font-semibold text-[#56657B]">Nothing</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-5 w-5 rounded-[5px] sm:h-6 sm:w-6 ${on}`} aria-hidden />
      ))}
      <span className="sr-only">{n}</span>
    </span>
  );
}

export default function OneBooking({ stage }: { stage: FitStage }) {
  const total = handCounts(stage);
  const col = "grid grid-cols-[1.15fr_1.2fr_0.9fr] gap-3 sm:gap-6";
  return (
    <div className="rounded-3xl bg-white p-5 ring-1 ring-[#DCE3EC] sm:p-8" role="table" aria-label="What you do by hand for one booking">
      <div role="row" className={`${col} items-end border-b-2 border-[#0E1A2B] pb-4`}>
        <span role="columnheader" className="text-base font-bold leading-tight text-[#56657B]">
          One booking
        </span>
        <span role="columnheader">
          <span className="block text-[44px] font-extrabold leading-none tabular-nums sm:text-[64px]">{total.today}</span>
          <span className="mt-1 block text-base font-bold leading-tight">by hand today</span>
        </span>
        <span role="columnheader">
          <span className="block text-[44px] font-extrabold leading-none tabular-nums sm:text-[64px]">{total.network}</span>
          <span className="mt-1 block text-base font-bold leading-tight">with us</span>
        </span>
      </div>
      {FIT_STEPS.map((s) => (
        <div key={s.key} role="row" className={`${col} items-center border-b border-[#DCE3EC] py-3.5 last:border-0 last:pb-0`}>
          <span role="rowheader" className="text-base font-bold leading-snug sm:text-lg">
            {s.title}
          </span>
          <span role="cell">
            <Squares n={todayFor(s, stage).byHand.length} on="bg-[#0E1A2B]" />
          </span>
          <span role="cell">
            <Squares n={s.network.byHand.length} on="bg-[#FFC42E] ring-1 ring-[#0E1A2B]/15" />
          </span>
        </div>
      ))}
    </div>
  );
}
