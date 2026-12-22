"use client";

import { useState } from "react";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { HANDOFF_STATUS_LABEL, type HandoffStatus } from "@/lib/max-handoffs";
import type { HandoffView } from "@/lib/server/max-handoffs";

// Someone our finder warmed up and handed to the business: how to reach
// them, their move, what we learned, and what happened next. Used in the
// dashboard (Sales) and on an outside client's private page.

const STATUS_STYLE: Record<HandoffStatus, string> = {
  new: "bg-yellow-400/15 text-yellow-300",
  contacted: "bg-sky-400/15 text-sky-300",
  booked: "bg-emerald-400/15 text-emerald-300",
  not_a_fit: "bg-slate-800/60 text-slate-500",
};

const NEXT: { status: HandoffStatus; label: string }[] = [
  { status: "contacted", label: "I reached out" },
  { status: "booked", label: "They booked" },
  { status: "not_a_fit", label: "Not a fit" },
];

const btn = "flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-bold";

export function ago(iso: string, now: Date = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m || 1} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

export default function HandoffCard({
  handoff: h,
  onStatus,
  now,
  compact,
}: {
  handoff: HandoffView;
  onStatus: (s: HandoffStatus) => Promise<boolean>;
  now?: Date;
  /** Always the phone layout (the /max page's phone mockup) */
  compact?: boolean;
}) {
  const [status, setStatus] = useState<HandoffStatus>(h.status);
  const [busy, setBusy] = useState(false);

  const change = async (next: HandoffStatus) => {
    const prev = status;
    setStatus(next);
    setBusy(true);
    const ok = await onStatus(next).catch(() => false);
    setBusy(false);
    if (!ok) setStatus(prev);
  };

  return (
    <li className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-handoff={h.readiness}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-extrabold">{h.name || "Someone moving"}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${h.readiness === "ready" ? "bg-yellow-400 text-slate-950" : "bg-slate-800 text-slate-300"}`}>
          {h.readiness === "ready" ? "Ready to book" : "Planning ahead"}
        </span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[status]}`}>{HANDOFF_STATUS_LABEL[status]}</span>
        <span className="ml-auto text-xs text-slate-500">{ago(h.createdAt, now)}</span>
      </div>

      <dl className={`mt-3 grid gap-x-4 gap-y-1 text-sm ${compact ? "" : "sm:grid-cols-[auto_1fr]"}`}>
        {h.lines.map((l) => (
          <div key={l.label} className="contents">
            <dt className="text-slate-400">{l.label}</dt>
            <dd className={`mb-1 text-slate-100 ${compact ? "" : "sm:mb-0"}`}>{l.value}</dd>
          </div>
        ))}
      </dl>
      {h.summary && <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-950/60 p-3 text-sm text-slate-200">{h.summary}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {h.phone && (
          <a href={`tel:${h.phone.replace(/[^\d+]/g, "")}`} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
            <Phone className="h-4 w-4" /> Call
          </a>
        )}
        {h.email && (
          <a href={`mailto:${h.email}`} className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}>
            <Mail className="h-4 w-4" /> Email
          </a>
        )}
        {(h.conversationUrl || h.profileUrl) && (
          <a href={(h.conversationUrl || h.profileUrl)!} target="_blank" rel="noopener noreferrer" className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}>
            <MessageCircle className="h-4 w-4" /> {h.conversationUrl ? "See the conversation" : "See their profile"}
          </a>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-800 pt-3">
        {NEXT.filter((n) => n.status !== status).map((n) => (
          <button
            key={n.status}
            type="button"
            disabled={busy}
            onClick={() => change(n.status)}
            className={`${btn} ${n.status === "not_a_fit" ? "text-slate-400 hover:bg-slate-800" : "bg-slate-800 text-white hover:bg-slate-700"} disabled:opacity-60`}
          >
            {n.label}
          </button>
        ))}
        {status !== "new" && (
          <button type="button" disabled={busy} onClick={() => change("new")} className={`${btn} text-slate-400 hover:bg-slate-800 disabled:opacity-60`}>
            Undo
          </button>
        )}
      </div>
    </li>
  );
}
