"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Get paid: one sheet for every way a customer can pay, for the deposit or
// the rest. Opening it changes nothing. The job only moves to "Waiting on
// payment" once the installer picks a way to be paid, and only if they say
// it's installed.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Banknote, CreditCard, Keyboard, Link as LinkIcon, Mail } from "lucide-react";
import BottomDrawer from "@/components/build/BottomDrawer";
import { chargeBalanceOffSession, chargeDepositOffSession, createDepositCheckoutSession, createPaymentSession, sendPaymentInvoice } from "@/app/actions/payments";
import { completeJob, markJobPaidManual } from "@/app/actions/jobs";
import { logActivityClient } from "@/lib/activity-client";
import { Busy, CopyButton, ErrorNote, OpenRow, primaryBtn, secondaryBtn, shareLink } from "@/components/dashboard/ui";
import { Tick } from "./ShoppingList";

const METHODS = [
  ["cash", "Cash"],
  ["venmo", "Venmo"],
  ["check", "Check"],
  ["zelle", "Zelle"],
  ["other", "Other"],
] as const;

export interface PaySheetProps {
  isOpen: boolean;
  onClose: () => void;
  leadId: string;
  customerName: string;
  customerEmail: string | null;
  /** Everything still owed */
  due: number;
  /** The deposit, when the job isn't booked yet and either can be collected */
  deposit: number | null;
  /** "Visa ending 4242", when a card can be charged */
  savedCard: string | null;
  savedCardFromPreviousOrder: boolean;
  /** Without Stripe, only cash and the like */
  stripeReady: boolean;
  /** Ask whether it's installed (booked, not marked finished yet) */
  askInstalled: boolean;
  installedDefault: boolean;
  fmt: (n: number) => string;
  /** Something happened. `clearing` = a card charge that lands in a moment. */
  onDone: (message: string, clearing?: boolean) => void;
  /** Stripe opened in another tab: refresh when they come back */
  onAway: () => void;
}

export default function PaySheet(p: PaySheetProps) {
  const first = p.customerName.split(" ")[0] || "The customer";
  const [step, setStep] = useState<"menu" | "charge" | "manual">("menu");
  const [part, setPart] = useState<"deposit" | "full">("deposit");
  const [method, setMethod] = useState<string>("cash");
  const [installed, setInstalled] = useState(p.installedDefault);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!p.isOpen) return;
    setStep("menu");
    setError(null);
    setFallback(null);
    setNote(null);
    setInstalled(p.installedDefault);
  }, [p.isOpen, p.installedDefault]);

  const isDeposit = p.deposit !== null && part === "deposit";
  const amount = isDeposit ? p.deposit! : p.due;
  const collectUrl = () => `${window.location.origin}/${isDeposit ? "pay" : "payment/collect"}/${p.leadId}`;

  /** Marks the job finished, if it's a booked job they say is installed */
  async function finishIfInstalled() {
    if (p.askInstalled && installed) await completeJob(p.leadId);
  }

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch (err) {
      console.error(`[PaySheet] ${name}:`, err);
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const charge = () =>
    run("charge", async () => {
      setFallback(null);
      const r = isDeposit ? await chargeDepositOffSession(p.leadId) : await chargeBalanceOffSession(p.leadId);
      if (r.success) {
        if (!isDeposit) await completeJob(p.leadId);
        p.onDone(`Charged ${p.fmt(amount)} to ${first}'s card.`, true);
      } else if (r.alreadyPaid) {
        p.onDone("This was already paid.", true);
      } else {
        setFallback(r.fallbackUrl ?? null);
        setError(r.error || "The card couldn't be charged. Send a payment link instead.");
      }
    });

  const markPaid = () =>
    run("manual", async () => {
      // Finishing first takes the job's materials out of stock
      const finished = await completeJob(p.leadId);
      if (!finished.success) return setError(finished.error || "Couldn't mark it paid. Please try again.");
      const r = await markJobPaidManual(p.leadId, method);
      if (!r.success) return setError(r.error || "Couldn't mark it paid. Please try again.");
      p.onDone(`Marked paid, ${p.fmt(p.due)}.${p.customerEmail ? ` ${first} gets a receipt by email.` : ""}`);
    });

  function typeCard() {
    // Opened on the tap itself: phones block a window that opens later
    const tab = window.open("", "_blank");
    run("type", async () => {
      const r = isDeposit
        ? await createDepositCheckoutSession({ leadId: p.leadId, customerEmail: p.customerEmail || undefined })
        : await createPaymentSession({ leadId: p.leadId, amount: p.due, customerEmail: p.customerEmail || undefined });
      if (!r.success || !r.url) {
        tab?.close();
        return setError(r.error || "Couldn't open the card page. Please try again.");
      }
      if (!isDeposit) await finishIfInstalled();
      p.onAway();
      if (tab) tab.location.href = r.url;
      else window.location.href = r.url;
      setNote("The card page is open in another tab. This job updates once the payment goes through.");
    });
  }

  const email = () =>
    run("email", async () => {
      const r = await sendPaymentInvoice({ leadId: p.leadId, amount: p.due, customerEmail: p.customerEmail!, customerName: p.customerName });
      if (!r.success) return setError(r.error || "The email didn't send. Please try again.");
      await finishIfInstalled();
      p.onDone(`Payment link emailed to ${p.customerEmail}.`);
    });

  const share = () =>
    run("share", async () => {
      const how = await shareLink(collectUrl(), isDeposit ? "Your quote" : "Payment link");
      if (how === "cancelled") return;
      if (isDeposit) logActivityClient({ action: "quote_link_copied", pagePath: "/dashboard/leads", detail: { lead_id: p.leadId } });
      else await finishIfInstalled();
      if (how === "copied") setNote("Link copied. Paste it in a text or message.");
      else p.onDone("Payment link sent.");
    });

  const back = (
    <button type="button" onClick={() => { setStep("menu"); setError(null); setFallback(null); }} className="-ml-1 mb-3 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white">
      <ArrowLeft className="h-4 w-4" aria-hidden /> Other ways to pay
    </button>
  );

  return (
    <BottomDrawer isOpen={p.isOpen} onClose={p.onClose} title={step === "manual" ? "Paid in person" : p.deposit !== null ? "Take a payment" : "Get paid"}>
      {step === "charge" && p.savedCard ? (
        <div className="space-y-4">
          <div>
            {back}
            <p className="text-lg text-slate-200">
              Charge <strong className="text-white">{p.fmt(amount)}</strong> to {p.customerName}&apos;s <strong className="text-white">{p.savedCard}</strong>?
            </p>
          </div>
          <p className="rounded-xl bg-amber-500/10 px-3.5 py-3 text-amber-200">Make sure {first} hasn&apos;t already paid you another way. This charges the card now.</p>
          <ErrorNote>{error}</ErrorNote>
          {fallback && <CopyButton text={fallback} label="Copy a payment link instead" className={secondaryBtn} />}
          <button type="button" onClick={charge} disabled={!!busy} className={primaryBtn}>
            <Busy on={busy === "charge"}>Charge {p.fmt(amount)}</Busy>
          </button>
          <p className="text-sm text-slate-400">
            {p.savedCardFromPreviousOrder ? "This card was saved on an earlier order with you." : isDeposit ? "This is the card they saved with you." : `${first} agreed to this when they paid the deposit.`}{" "}
            <a href="/legal/terms#payment-method-on-file" target="_blank" className="underline hover:text-white">
              Saved card terms
            </a>
            . They get a receipt by email.
          </p>
        </div>
      ) : step === "manual" ? (
        <div className="space-y-4">
          <div>
            {back}
            <p className="text-lg text-slate-200">
              How did {first} pay the <strong className="text-white">{p.fmt(p.due)}</strong>?
            </p>
          </div>
          <div role="radiogroup" aria-label="How they paid" className="grid grid-cols-3 gap-2">
            {METHODS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={method === id}
                onClick={() => setMethod(id)}
                className={`min-h-12 rounded-xl font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${method === id ? "bg-white text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="button" onClick={markPaid} disabled={!!busy} className={primaryBtn}>
            <Busy on={busy === "manual"}>Mark paid, {p.fmt(p.due)}</Busy>
          </button>
          <p className="text-sm text-slate-400">
            This closes the job{p.customerEmail ? ` and emails ${first} a receipt with a link to review you` : ""}. It can&apos;t be undone.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {p.deposit !== null ? (
            <div role="radiogroup" aria-label="How much" className="grid grid-cols-2 gap-2">
              {([["deposit", "Deposit", p.deposit], ["full", "Full amount", p.due]] as const).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={part === id}
                  onClick={() => setPart(id)}
                  className={`min-h-16 rounded-xl px-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${part === id ? "bg-white text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}
                >
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-lg font-extrabold">{p.fmt(n)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-3xl font-extrabold text-white">{p.fmt(p.due)}</p>
          )}

          <ErrorNote>{error}</ErrorNote>
          {note && (
            <p role="status" className="rounded-xl bg-emerald-500/15 px-3.5 py-3 font-medium text-emerald-300">
              {note}
            </p>
          )}

          <div className={`divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-950 ${busy ? "pointer-events-none opacity-60" : ""}`} aria-busy={!!busy}>
            {p.stripeReady && p.savedCard && (
              <OpenRow icon={CreditCard} title={`Charge ${p.savedCard}`} detail={p.savedCardFromPreviousOrder ? "Saved on an earlier order" : p.deposit !== null ? "The card they saved with you" : "The card they paid the deposit with"} onClick={() => { setError(null); setStep("charge"); }} />
            )}
            {!isDeposit && <OpenRow icon={Banknote} title="They paid me in person" detail="Cash, Venmo, check or Zelle" onClick={() => { setError(null); setStep("manual"); }} />}
            {p.stripeReady && (
              <>
                <OpenRow icon={Keyboard} title={busy === "type" ? "Opening…" : "Type in a card"} detail="Opens a secure card page" onClick={typeCard} />
                {!isDeposit && p.customerEmail && <OpenRow icon={Mail} title={busy === "email" ? "Sending…" : "Email a payment link"} detail={`Goes to ${p.customerEmail} now`} onClick={email} />}
                <OpenRow icon={LinkIcon} title={isDeposit ? "Send the quote link" : "Send a payment link"} detail={isDeposit ? "They pick a date and pay the deposit" : "Text it or share it any way you like"} onClick={share} />
              </>
            )}
          </div>

          {!p.stripeReady && (
            <Link href="/dashboard/profile?view=payouts" className="block rounded-xl bg-slate-950 px-4 py-3.5 text-slate-300 hover:text-white">
              Want to take cards and send payment links? <span className="font-bold text-yellow-400">Connect Stripe</span>
            </Link>
          )}

          {p.askInstalled && p.stripeReady && (
            <button type="button" role="checkbox" aria-checked={installed} onClick={() => setInstalled(!installed)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
              <Tick on={installed} />
              <span>
                <span className="block font-bold text-white">This job is installed</span>
                <span className="block text-sm text-slate-400">Moves it to Waiting on payment when you send a link or open the card page.</span>
              </span>
            </button>
          )}
        </div>
      )}
    </BottomDrawer>
  );
}
