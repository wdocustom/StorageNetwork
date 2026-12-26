"use client";

// The job's money, top to bottom like a receipt: what it costs, what's been
// paid, what's left, and what the installer keeps.

import { useEffect, useState } from "react";
import type { LeadDetail } from "@/app/dashboard/leads/[id]/JobTicketView";
import type { TicketExtras } from "@/app/dashboard/leads/[id]/ticket-extras";
import { setJobDiscount } from "@/app/actions/jobs";
import { Busy, Card, ErrorNote, inputCls, quietBtn } from "@/components/dashboard/ui";

export default function MoneyCard({
  lead,
  extras,
  due,
  deposit,
  paid,
  canDiscount,
  fmt,
  onRefresh,
}: {
  lead: LeadDetail;
  extras: TicketExtras;
  due: number;
  deposit: number;
  paid: boolean;
  canDiscount: boolean;
  fmt: (n: number) => string;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = lead.estimated_price || 0;
  const tax = lead.sales_tax_amount || 0;
  const discount = lead.discount_amount || 0;
  const indoor = ((lead.quote_data ?? []) as { indoorDelivery?: boolean; indoorDeliveryFee?: number; quantity?: number }[]).reduce(
    (n, u) => n + (u.indoorDelivery && u.indoorDeliveryFee ? u.indoorDeliveryFee * (u.quantity || 1) : 0),
    0,
  );

  async function save(value: { code: string } | { amount: number }) {
    setBusy(true);
    setError(null);
    try {
      const r = await setJobDiscount(lead.id, value);
      if (!r.success) return setError(r.error || "Couldn't save the discount. Please try again.");
      setInput("");
      setOpen(false);
      onRefresh();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // Older quotes saved a code without working out its amount
  const unresolved = canDiscount && lead.discount_code && !discount ? lead.discount_code : null;
  useEffect(() => {
    if (!unresolved) return;
    setJobDiscount(lead.id, { code: unresolved }).then((r) => r.success && r.discountAmount && onRefresh(), () => {});
  }, [unresolved, lead.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const raw = input.trim();
    if (!raw || busy) return;
    const dollars = raw.replace(/[$,\s]/g, "");
    save(/^\d+(\.\d{1,2})?$/.test(dollars) ? { amount: Number(dollars) } : { code: raw.toUpperCase() });
  }

  return (
    <Card title="Money">
      <dl className="space-y-2 text-slate-300">
        <Line label="Job price" value={fmt(total)} note={indoor > 0 ? `Includes ${fmt(indoor)} for indoor delivery` : undefined} />
        {tax > 0 && <Line label="Sales tax" value={fmt(tax)} />}
        {discount > 0 && (
          <Line
            label={lead.discount_code ? `Discount (${lead.discount_code})` : "Discount"}
            value={`−${fmt(discount)}`}
            action={
              canDiscount && (
                <button type="button" onClick={() => save({ amount: 0 })} disabled={busy} className={quietBtn}>
                  Remove
                </button>
              )
            }
          />
        )}
        {lead.deposit_paid && deposit > 0 && <Line label="Deposit paid" value={`−${fmt(Math.min(deposit, total))}`} />}
        {extras.tip > 0 && <Line label="Tip" value={fmt(extras.tip)} note="All yours, no platform fee" />}
        <div className="flex items-baseline justify-between gap-4 border-t border-slate-800 pt-3 text-lg font-extrabold text-white">
          <dt>{paid ? "Paid in full" : lead.deposit_paid ? "Left to collect" : "Total to collect"}</dt>
          <dd>{fmt(paid ? Math.max(0, total + tax - discount) : due)}</dd>
        </div>
        {!lead.deposit_paid && !paid && deposit > 0 && lead.status !== "payment_pending" && <Line label="Deposit to book" value={fmt(deposit)} />}
      </dl>

      {canDiscount && discount === 0 && !open && (
        <button type="button" onClick={() => setOpen(true)} className={`${quietBtn} mt-1`}>
          Add a discount
        </button>
      )}
      {open && (
        <form onSubmit={apply} className="mt-3 flex gap-2">
          <input autoFocus aria-label="Dollar amount or discount code" placeholder="$50 or a code" value={input} onChange={(e) => { setInput(e.target.value); setError(null); }} className={inputCls} />
          <button type="submit" disabled={busy || !input.trim()} className="flex min-h-12 shrink-0 items-center rounded-xl bg-white px-5 font-extrabold text-slate-950 disabled:opacity-50">
            <Busy on={busy}>Apply</Busy>
          </button>
        </form>
      )}
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-4 rounded-xl bg-slate-950 p-3.5">
        <p className="flex items-baseline justify-between gap-4 font-extrabold text-emerald-400">
          <span>You {paid ? "kept" : "keep"} about</span>
          <span className="text-lg">{fmt(Math.max(0, extras.netProfit - discount))}</span>
        </p>
        <p className="mt-1 text-sm text-slate-400">
          After {fmt(extras.materialCost)} in materials
          {extras.feeRate > 0 ? ` and the ${Math.round(extras.feeRate * 1000) / 10}% ${extras.feeRate > 0.1 ? "network" : "platform"} fee (${fmt(extras.feeAmount)}${lead.deposit_paid ? ", taken from the deposit" : ""})` : ". No platform fee on this job"}
          {extras.partnerCut > 0 ? `, and ${fmt(extras.partnerCut)} to your referral partner` : ""}.
        </p>
      </div>
    </Card>
  );
}

function Line({ label, value, note, action }: { label: string; value: string; note?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <span>{label}</span>
        {action}
        {note && <span className="block w-full text-sm text-slate-400">{note}</span>}
      </dt>
      <dd className="shrink-0 font-bold text-white">{value}</dd>
    </div>
  );
}
