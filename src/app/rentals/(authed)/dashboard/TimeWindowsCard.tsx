"use client";

// Pricing: the time windows customers pick for delivery and pickup.
// None set: customers pick a date and the business arranges the time.

import { useState } from "react";
import { Clock, Loader2, Plus, X } from "lucide-react";
import { saveMyTimeWindows } from "@/app/actions/tote-business";
import { WINDOW_LIMITS, WINDOW_SUGGESTIONS } from "@/lib/tote-discounts";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

export default function TimeWindowsCard({ windows, onSaved }: { windows: string[]; onSaved: (w: string[]) => void }) {
  const [list, setList] = useState<string[]>(windows);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const has = (w: string) => list.some((x) => x.toLowerCase() === w.trim().toLowerCase());
  const add = (w: string) => {
    const t = w.replace(/\s+/g, " ").trim();
    if (!t || has(t) || list.length >= WINDOW_LIMITS.max) return;
    setList((l) => [...l, t]);
    setDraft("");
    setMsg(null);
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const res = await saveMyTimeWindows(list).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setList(res.windows);
    onSaved(res.windows);
    setMsg({ ok: true, text: res.windows.length ? "Saved. Customers pick one for delivery and one for pickup." : "Saved. Customers just pick a date." });
  };

  return (
    <section className={`${card} space-y-4`} aria-labelledby="windows-h">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <Clock className="h-5 w-5" />
        </span>
        <div>
          <h2 id="windows-h" className="text-lg font-extrabold">
            Delivery and pickup times
          </h2>
          <p className="text-sm text-slate-400">Customers pick a delivery and a pickup window right after they book, on the page where they add their address. Leave empty to set times with them yourself.</p>
        </div>
      </div>

      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((w) => (
            <li key={w} className="flex items-center gap-1 rounded-full bg-slate-800 py-1.5 pl-3.5 pr-1.5 text-sm font-bold">
              {w}
              <button type="button" onClick={() => setList((l) => l.filter((x) => x !== w))} className="rounded-full p-1 text-slate-400 hover:bg-slate-700 hover:text-white" aria-label={`Remove ${w}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {list.length < WINDOW_LIMITS.max && (
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add(draft);
            }}
            className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400"
          >
            <input
              className="w-36 bg-transparent px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="9 AM–12 PM"
              maxLength={WINDOW_LIMITS.maxLen}
              aria-label="New time window"
            />
            <button type="submit" disabled={!draft.trim()} className="px-2.5 text-slate-400 hover:text-yellow-400 disabled:opacity-40" aria-label="Add time window">
              <Plus className="h-4 w-4" />
            </button>
          </form>
          {WINDOW_SUGGESTIONS.filter((w) => !has(w)).map((w) => (
            <button key={w} type="button" onClick={() => add(w)} className="rounded-full border border-slate-700 px-3 py-1.5 text-sm font-semibold hover:border-yellow-400">
              + {w}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save times
        </button>
        {msg && (
          <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
    </section>
  );
}
