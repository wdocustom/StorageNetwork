"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Mail, Phone, Send } from "lucide-react";
import { MAX_LEAD_STATUS_LABEL, type MaxLead, type MaxLeadStatus } from "@/lib/max-leads";
import { AUDIENCE_BY_KEY } from "@/lib/max-audiences";

// One MAX Marketing lead: a listing agent (email draft, comment for their
// post) or someone asking about moving (reply draft, link to the post).
// Presentational: the panel does the saving and sending.

export const STATUS_STYLE: Record<MaxLeadStatus, string> = {
  new: "bg-yellow-400/15 text-yellow-300",
  contacted: "bg-sky-400/15 text-sky-300",
  converted: "bg-emerald-400/15 text-emerald-300",
  dismissed: "bg-slate-800/60 text-slate-500",
};

const SOURCE_LABEL: Record<string, string> = { reddit: "Reddit", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", nextdoor: "Nextdoor", web: "Web" };
const sourceLabel = (s: string) => SOURCE_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function ago(iso: string, now: Date = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m || 1} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

const iconBtn = "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-yellow-400 hover:bg-slate-700";
const smallBtn = "flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-bold";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          },
          () => {}
        );
      }}
      className={`${smallBtn} bg-slate-800 text-white hover:bg-slate-700`}
    >
      {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : label}
    </button>
  );
}

export interface MaxLeadCardProps {
  lead: MaxLead;
  onStatus: (status: MaxLeadStatus) => void;
  onSend: (edited: { subject: string; body: string }) => Promise<string | null>;
  now?: Date;
}

export default function MaxLeadCard({ lead, onStatus, onSend, now }: MaxLeadCardProps) {
  const [open, setOpen] = useState(lead.status === "new");
  const [subject, setSubject] = useState(lead.draft_subject ?? "");
  const [body, setBody] = useState(lead.draft_email ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const agent = lead.kind === "listing_agent";
  const where = [lead.matched_city, lead.matched_zip].filter(Boolean).join(" ");

  const send = async () => {
    setSending(true);
    setError("");
    const err = await onSend({ subject, body });
    setSending(false);
    if (err) setError(err);
  };

  return (
    <li className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-lead={lead.kind}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left" aria-expanded={open}>
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold">{agent ? lead.agent_name : lead.org_name || lead.title || (lead.audience ? AUDIENCE_BY_KEY.get(lead.audience)?.label : null) || "Asking about moving"}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[lead.status]}`}>{MAX_LEAD_STATUS_LABEL[lead.status]}</span>
          </span>
          {agent ? (
            <>
              {lead.brokerage && <span className="mt-0.5 block truncate text-sm text-slate-400">{lead.brokerage}</span>}
              <span className="mt-1 block text-sm text-slate-300">
                {lead.listing_address ? `Just listed ${lead.listing_address}` : "Posted a new listing"}
                <span className="text-slate-500">
                  {[lead.listed_on ? day(lead.listed_on) : null, `on ${sourceLabel(lead.source)}`].filter(Boolean).map((t) => `, ${t}`).join("")}
                </span>
              </span>
            </>
          ) : (
            <>
              <span className="mt-0.5 block text-xs text-slate-500">
                {[lead.audience ? AUDIENCE_BY_KEY.get(lead.audience)?.label : null, sourceLabel(lead.source), lead.author, lead.posted_at ? ago(lead.posted_at, now) : null].filter(Boolean).join(", ")}
              </span>
              {lead.snippet && <span className={`mt-1 block text-sm text-slate-300 ${open ? "" : "line-clamp-2"}`}>{lead.snippet}</span>}
            </>
          )}
          {where && <span className="mt-1 block text-xs text-slate-500">Near {where}</span>}
          {lead.replied_at && <span className="mt-1 block text-xs font-bold text-sky-300">We reached out {ago(lead.replied_at, now)}. If they're ready, they'll show up under Ready to book.</span>}
        </button>
        {agent && (
          <span className="flex gap-2">
            {lead.agent_phone && (
              <a href={tel(lead.agent_phone)} aria-label={`Call ${lead.agent_name}`} className={iconBtn}>
                <Phone className="h-4 w-4" />
              </a>
            )}
            {lead.agent_url && (
              <a href={lead.agent_url} target="_blank" rel="noopener noreferrer" aria-label={`${lead.agent_name}'s page`} className={iconBtn}>
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </span>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
          {agent ? (
            <>
              <div>
                <p className="mb-1 text-xs font-bold text-slate-400">
                  {lead.sent_at ? `Emailed ${ago(lead.sent_at, now)}` : lead.agent_email ? `Email to ${lead.agent_email}` : "Email (no address found; copy it to send yourself)"}
                </p>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={!!lead.sent_at}
                  aria-label="Subject"
                  className="mb-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-yellow-400 disabled:opacity-60"
                />
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  disabled={!!lead.sent_at}
                  rows={8}
                  aria-label="Message"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-yellow-400 disabled:opacity-60"
                />
                {error && <p className="mt-1 text-sm text-red-400">{error}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {lead.agent_email && !lead.sent_at && (
                    <button type="button" onClick={send} disabled={sending} className={`${smallBtn} bg-yellow-400 text-slate-950 hover:bg-yellow-300 disabled:opacity-60`}>
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send email
                    </button>
                  )}
                  {lead.agent_email && !lead.sent_at && (
                    <a href={`mailto:${lead.agent_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className={`${smallBtn} bg-slate-800 text-white hover:bg-slate-700`}>
                      <Mail className="h-4 w-4" /> Open in my email
                    </a>
                  )}
                  <CopyButton text={`${subject}\n\n${body}`} label="Copy email" />
                </div>
              </div>
              {lead.draft_social && (
                <div>
                  <p className="mb-1 text-xs font-bold text-slate-400">Comment for their listing post</p>
                  <p className="whitespace-pre-line rounded-lg bg-slate-950/60 p-3 text-sm text-slate-200">{lead.draft_social}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <CopyButton text={lead.draft_social} label="Copy comment" />
                    {lead.source_url && (
                      <a href={lead.source_url} target="_blank" rel="noopener noreferrer" className={`${smallBtn} bg-slate-800 text-white hover:bg-slate-700`}>
                        <ExternalLink className="h-4 w-4" /> Open post
                      </a>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <p className="mb-1 text-xs font-bold text-slate-400">Your reply</p>
              <p className="whitespace-pre-line rounded-lg bg-slate-950/60 p-3 text-sm text-slate-200">{lead.draft_reply}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {lead.draft_reply && <CopyButton text={lead.draft_reply} label="Copy reply" />}
                {lead.source_url && (
                  <a href={lead.source_url} target="_blank" rel="noopener noreferrer" className={`${smallBtn} bg-slate-800 text-white hover:bg-slate-700`}>
                    <ExternalLink className="h-4 w-4" /> Open post
                  </a>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500">Copy the reply, open the post, and paste it as a comment. Edit it to sound like you.</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
            {(["contacted", "converted", "dismissed"] as const)
              .filter((s) => s !== lead.status)
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onStatus(s)}
                  className={`${smallBtn} ${s === "dismissed" ? "text-slate-400 hover:bg-slate-800" : "bg-slate-800 text-white hover:bg-slate-700"}`}
                >
                  {s === "contacted" ? "Mark contacted" : s === "converted" ? "Mark converted" : "Dismiss"}
                </button>
              ))}
            {lead.status === "dismissed" && (
              <button type="button" onClick={() => onStatus("new")} className={`${smallBtn} text-slate-400 hover:bg-slate-800`}>
                Restore
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
