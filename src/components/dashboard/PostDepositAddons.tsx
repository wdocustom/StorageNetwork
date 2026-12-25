"use client";

import { useState } from "react";
import { chargeAddonDepositOffSession, sendAddonDepositLink } from "@/app/actions/payments";
import type { LeadAddon } from "@/lib/server/lead-addons";
import { Busy, Card, CopyButton, ErrorNote, secondaryBtn } from "@/components/dashboard/job/ui";

// ═══════════════════════════════════════════════════════════════════════════
// PostDepositAddons — items added to a job after its deposit
//
// Lists each add-on with its own deposit, and lets the installer collect the
// pending add-on deposit: charge the card on file, email the customer the
// /payment/addon link, or copy it. Anything left unpaid is simply part of the
// final balance (its platform fee comes out of that charge).
// ═══════════════════════════════════════════════════════════════════════════

const STATUS_LABEL: Record<LeadAddon["status"], { text: string; cls: string }> = {
  pending: { text: "Deposit due", cls: "text-amber-300" },
  paid: { text: "Deposit paid", cls: "text-emerald-400" },
  collected_with_balance: { text: "Paid with the balance", cls: "text-emerald-400" },
  invoiced: { text: "Paid outside the platform", cls: "text-slate-400" },
};

interface Props {
  leadId: string;
  addons: LeadAddon[];
  customerEmail: string | null;
  savedCard: string | null;
  isPaid: boolean;
  fmt: (n: number) => string;
  onRefresh: () => void;
}

export default function PostDepositAddons({ leadId, addons, customerEmail, savedCard, isPaid, fmt, onRefresh }: Props) {
  const [busy, setBusy] = useState<null | "charge" | "email">(null);
  const [confirm, setConfirm] = useState(false);
  const [charged, setCharged] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (addons.length === 0) return null;

  const pending = addons.filter((a) => a.status === "pending");
  const pendingDeposit = Math.round(pending.reduce((s, a) => s + a.deposit_amount, 0) * 100) / 100;

  async function run(kind: "charge" | "email") {
    setBusy(kind);
    setMessage(null);
    setError(null);
    try {
      const r = kind === "charge" ? await chargeAddonDepositOffSession(leadId) : await sendAddonDepositLink(leadId);
      if (!r.success) setError(r.error || (kind === "charge" ? "The card couldn't be charged." : "The email didn't send."));
      else if (kind === "email") setMessage(`Link emailed to ${customerEmail}.`);
      else {
        setMessage(`Charged ${fmt(pendingDeposit)}. It shows as paid in a moment.`);
        setCharged(true);
        // The payment is recorded a moment after the charge
        setTimeout(onRefresh, 3000);
        setTimeout(onRefresh, 8000);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(null);
      setConfirm(false);
    }
  }

  return (
    <Card title="Added after the deposit">
      <ul className="divide-y divide-slate-800">
        {addons.map((a) => (
          <li key={a.id} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="font-bold text-white">{a.description || "Add-on"}</p>
              <p className="text-sm text-slate-400">
                {fmt(a.deposit_amount)} deposit
                {a.platform_fee > 0 && `, ${fmt(a.platform_fee)} platform fee`}
                {a.sales_tax_amount > 0 && `, ${fmt(a.sales_tax_amount)} tax`}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-bold text-white">+{fmt(a.amount)}</p>
              <p className={`text-sm ${STATUS_LABEL[a.status].cls}`}>{STATUS_LABEL[a.status].text}</p>
            </div>
          </li>
        ))}
      </ul>

      {pending.length > 0 && !isPaid && (
        <div className="mt-2 space-y-2.5">
          <p className="text-slate-300">
            <strong className="text-white">{fmt(pendingDeposit)}</strong> deposit due on this. Skip it and it&apos;s collected with the final payment.
          </p>
          {savedCard && !charged && (
            <button type="button" onClick={() => (confirm ? run("charge") : setConfirm(true))} disabled={!!busy} className={secondaryBtn}>
              <Busy on={busy === "charge"}>{confirm ? `Yes, charge ${fmt(pendingDeposit)} now` : `Charge ${savedCard}`}</Busy>
            </button>
          )}
          <div className="flex gap-2.5">
            {customerEmail && (
              <button type="button" onClick={() => run("email")} disabled={!!busy} className={secondaryBtn}>
                <Busy on={busy === "email"}>Email a link</Busy>
              </button>
            )}
            <CopyButton text={typeof window === "undefined" ? "" : `${window.location.origin}/payment/addon/${leadId}`} label="Copy link" className={secondaryBtn} />
          </div>
        </div>
      )}
      {message && <p role="status" className="mt-3 text-sm font-medium text-emerald-400">{message}</p>}
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </Card>
  );
}
