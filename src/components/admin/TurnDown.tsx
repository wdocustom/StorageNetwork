"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote, inputCls } from "@/components/dashboard/ui";
import { smallBtn } from "@/components/admin/ui";

/** Say no to an application, after a second look */
export function TurnDown({ name, done, onReject }: { name: string; done: string; onReject: (notes: string) => Promise<{ success: boolean; error?: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-12 w-full rounded-xl font-semibold text-red-300 hover:bg-slate-900">
        Turn them down
      </button>
    );
  return (
    <section className="rounded-2xl bg-slate-900 p-4">
      <h2 className="text-lg font-extrabold">Turn down {name}?</h2>
      <p className="mt-1 text-slate-300">They get a short, polite email saying not at this time.</p>
      <label className="mt-3 block">
        <span className="mb-1.5 block font-semibold">Notes for yourself, if you want</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputCls} py-3`} />
      </label>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className={`${smallBtn} flex-1`}>
          Go back
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await onReject(notes.trim()).catch(() => ({ success: false, error: "That didn't go through. Try again." }));
            if (r.success) return router.replace(done);
            setBusy(false);
            setError(r.error ?? "That didn't go through. Try again.");
          }}
          className="min-h-11 flex-1 rounded-xl bg-red-600 px-4 text-sm font-extrabold text-white hover:bg-red-500 disabled:opacity-50"
        >
          {busy ? "Sending" : "Turn them down"}
        </button>
      </div>
      <div className="mt-2 empty:hidden">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </section>
  );
}
