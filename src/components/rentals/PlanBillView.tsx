import { billDay, billMoney, billWords, type PlanBill } from "@/lib/plan-bill";

const TONE = { good: "bg-emerald-400/15 text-emerald-300", promo: "bg-yellow-400/15 text-yellow-300", bad: "bg-red-400/15 text-red-300", quiet: "bg-slate-800 text-slate-300" };

export function BillBadge({ bill }: { bill: PlanBill }) {
  const w = billWords(bill);
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${TONE[w.tone]}`}>{w.badge}</span>;
}

/** The dated charges, the day the regular price starts pointed out */
export function ChargeList({ rows, fullCents, per }: { rows: { label: string; cents: number }[]; fullCents: number; per: "month" | "year" }) {
  return (
    <ul className="mt-3 divide-y divide-slate-800 border-y border-slate-800 text-sm tabular-nums">
      {rows.map((r) => (
        <li key={r.label} className="flex items-baseline justify-between gap-4 py-2">
          <span className="text-slate-300">{r.label}</span>
          <span className="text-right">
            <span className="font-bold text-white">{billMoney(r.cents)}</span>
            {r.cents >= fullCents && <span className="block text-xs text-slate-400">regular price, every {per} from here</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A plan's billing: free, half off until when, or the regular price */
export default function PlanBillView({ bill, heading = true, offer = true }: { bill: PlanBill; heading?: boolean; offer?: boolean }) {
  const w = billWords(bill);
  const dated = bill.kind === "promo" || bill.kind === "full" || bill.kind === "past_due";
  const rows = [
    ...(bill.lastPaid ? [{ label: `Paid ${billDay(bill.lastPaid.at)}`, cents: bill.lastPaid.cents, past: true }] : []),
    ...(dated ? bill.upcoming.map((c) => ({ label: billDay(c.at), cents: c.cents, past: false })) : []),
  ];
  return (
    <div>
      {heading && (
        <p className="flex flex-wrap items-center gap-2 font-bold">
          {bill.plan} <BillBadge bill={bill} />
        </p>
      )}
      <p className="mt-1 text-sm text-slate-300">{w.line}</p>
      {offer && bill.offer && <p className="mt-1 text-sm font-semibold text-yellow-300">{bill.offer}</p>}
      {bill.kind === "promo" && rows.length > 0 && <ChargeList rows={rows} fullCents={bill.fullCents ?? 0} per={bill.per} />}
    </div>
  );
}
