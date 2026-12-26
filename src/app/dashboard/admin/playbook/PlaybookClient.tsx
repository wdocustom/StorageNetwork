"use client";

import { useState } from "react";
import { adminPlaybookChanges, adminUndoPlaybookChange } from "@/app/actions/admin-playbook";
import type { ChangeSummary } from "@/lib/server/max-playbook";

const FIELD_LABEL: Record<string, string> = {
  label: "Name",
  who: "Who",
  angle: "Business's own message",
  hook: "Comment opener",
  pitch: "Partner pitch",
  lookFor: "Looks for",
  where: "Where",
  group: "Group",
  approach: "How to reach them",
  peakMonths: "Busy months",
  sensitive: "Handle with care",
};

const STATUS: Record<ChangeSummary["status"], { text: string; cls: string }> = {
  live: { text: "Live", cls: "bg-emerald-400/15 text-emerald-300" },
  blocked: { text: "Blocked", cls: "bg-red-500/15 text-red-300" },
  undone: { text: "Undone", cls: "bg-slate-700 text-stone-300" },
};

const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v));

export default function PlaybookClient({ initial }: { initial: ChangeSummary[] }) {
  const [changes, setChanges] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  if (changes.length === 0) return <p className="rounded-2xl bg-slate-900 p-4 text-slate-300">No changes yet. Grokbot&apos;s first ones will show here.</p>;

  return (
    <ul className="space-y-3">
      {changes.map((c) => (
        <li key={c.id} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-black">{c.kind === "rule" ? "New rule" : c.key}</p>
              <p className="text-xs text-stone-500">{new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS[c.status].cls}`}>{STATUS[c.status].text}</span>
              {c.status === "live" && (
                <button
                  type="button"
                  disabled={busy === c.id}
                  onClick={async () => {
                    setBusy(c.id);
                    await adminUndoPlaybookChange(c.id).catch(() => null);
                    setChanges(await adminPlaybookChanges());
                    setBusy(null);
                  }}
                  className="min-h-9 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700 disabled:opacity-60"
                >
                  {busy === c.id ? "Undoing" : "Undo"}
                </button>
              )}
            </div>
          </div>
          {c.rule && <p className="mt-2 text-sm text-stone-200">{c.rule}</p>}
          {c.fields && (
            <dl className="mt-2 space-y-1 text-sm">
              {Object.entries(c.fields).map(([k, v]) => (
                <div key={k}>
                  <dt className="inline text-stone-400">{FIELD_LABEL[k] ?? k}: </dt>
                  <dd className="inline text-stone-200">{show(v)}</dd>
                </div>
              ))}
            </dl>
          )}
          {c.note && <p className="mt-2 text-xs text-stone-400">Why: {c.note}</p>}
          {c.reasons.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-red-300">
              {c.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
