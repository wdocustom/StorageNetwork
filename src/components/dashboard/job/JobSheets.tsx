"use client";

// The ticket's two small forms: the install date and the customer's contact.

import { useEffect, useState } from "react";
import BottomDrawer from "@/components/build/BottomDrawer";
import { rescheduleJob, scheduleJob, updateCustomerContact } from "@/app/actions/jobs";
import { todayInstallDateKey, toInstallDateKey } from "@/utils/installDate";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

export function DateSheet({
  isOpen,
  onClose,
  leadId,
  scheduledAt,
  customerName,
  customerEmail,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  leadId: string;
  scheduledAt: string | null;
  customerName: string;
  customerEmail: string | null;
  onSaved: () => void;
}) {
  const current = toInstallDateKey(scheduledAt) ?? "";
  const [date, setDate] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    setDate(current);
    setError(null);
  }, [isOpen, current]);

  // Stays open on a failure: closing would look like the date was saved
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!date || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await (current ? rescheduleJob : scheduleJob)(leadId, date, customerEmail || "", customerName);
      if (!r.success) setError(r.error || "Couldn't save the install date. Please try again.");
      else {
        onSaved();
        onClose();
      }
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomDrawer isOpen={isOpen} onClose={onClose} title={current ? "Change the install date" : "Pick an install date"}>
      <form onSubmit={save} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block font-bold text-white">Install date</span>
          <input type="date" required min={todayInstallDateKey()} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" disabled={busy || !date || date === current} className={primaryBtn}>
          <Busy on={busy}>Save date</Busy>
        </button>
        <p className="text-sm text-slate-400">
          {customerEmail
            ? `${customerName.split(" ")[0]} gets an email with the ${current ? "new " : ""}date, and a reminder the day before.`
            : "There's no email on this job, so let the customer know yourself."}
        </p>
      </form>
    </BottomDrawer>
  );
}

export function ContactSheet({
  isOpen,
  onClose,
  leadId,
  customerName,
  email: savedEmail,
  phone: savedPhone,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  leadId: string;
  customerName: string;
  email: string | null;
  phone: string | null;
  onSaved: () => void;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    setEmail(savedEmail ?? "");
    setPhone(savedPhone ?? "");
    setError(null);
  }, [isOpen, savedEmail, savedPhone]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await updateCustomerContact(leadId, { email: email || null, phone: phone || null });
      if (!r.success) setError(r.error || "Couldn't save. Please try again.");
      else {
        onSaved();
        onClose();
      }
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomDrawer isOpen={isOpen} onClose={onClose} title={`${customerName.split(" ")[0]}'s contact details`}>
      <form onSubmit={save} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block font-bold text-white">Phone</span>
          <input type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1.5 block font-bold text-white">Email</span>
          <input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@email.com" className={inputCls} />
          <span className="mt-1.5 block text-sm text-slate-400">Receipts, date changes and reminders go here.</span>
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" disabled={busy} className={primaryBtn}>
          <Busy on={busy}>Save</Busy>
        </button>
      </form>
    </BottomDrawer>
  );
}
