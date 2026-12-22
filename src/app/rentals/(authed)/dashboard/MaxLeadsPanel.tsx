"use client";

import { useState } from "react";
import { Megaphone } from "lucide-react";
import { MAX_LEAD_STATUS_LABEL, type MaxLead, type MaxLeadKind, type MaxLeadStatus } from "@/lib/max-leads";
import { sendMyMaxLeadEmail, setMyHandoffStatus, setMyMaxLeadStatus, setMyMaxLeadsAutoSend, type MyMaxLeads } from "@/app/actions/max-leads";
import HandoffCard from "@/components/max/HandoffCard";
import MaxLeadCard from "./MaxLeadCard";

// MAX Marketing leads inside Sales: listing agents near you (with an email
// and a comment drafted) and people asking about moving in your area (with
// a reply drafted). Newest first; filter by status.

const KIND_LABEL: Record<MaxLeadKind, string> = { listing_agent: "Listing agents", moving_post: "Local moving leads", audience: "People to reach" };
const KINDS: MaxLeadKind[] = ["listing_agent", "moving_post", "audience"];

export default function MaxLeadsPanel({ data, onChange }: { data: MyMaxLeads; onChange: (next: MyMaxLeads) => void }) {
  const [kind, setKind] = useState<MaxLeadKind>(() => (data.leads.some((l) => l.kind === "listing_agent" && l.status === "new") || !data.leads.some((l) => l.kind === "moving_post") ? "listing_agent" : "moving_post"));
  const [status, setStatus] = useState<MaxLeadStatus | "all">(() => (data.leads.some((l) => l.status === "new") ? "new" : "all"));
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoError, setAutoError] = useState("");

  const ofKind = data.leads.filter((l) => l.kind === kind);
  const shown = status === "all" ? ofKind : ofKind.filter((l) => l.status === status);
  const patch = (id: string, p: Partial<MaxLead>) => onChange({ ...data, leads: data.leads.map((l) => (l.id === id ? { ...l, ...p } : l)) });

  const changeStatus = async (lead: MaxLead, next: MaxLeadStatus) => {
    const prev = lead.status;
    patch(lead.id, { status: next });
    const r = await setMyMaxLeadStatus(lead.id, next).catch(() => ({ ok: false as const, error: "" }));
    if (!r.ok) patch(lead.id, { status: prev });
  };

  const send = async (lead: MaxLead, edited: { subject: string; body: string }) => {
    const r = await sendMyMaxLeadEmail(lead.id, edited).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!r.ok) return r.error;
    patch(lead.id, { status: "contacted", sent_at: new Date().toISOString(), draft_subject: edited.subject, draft_email: edited.body });
    return null;
  };

  const toggleAuto = async () => {
    setAutoBusy(true);
    setAutoError("");
    const r = await setMyMaxLeadsAutoSend(!data.autoSend).catch(() => ({ ok: false as const, error: "Couldn't save. Please try again." }));
    setAutoBusy(false);
    if (!r.ok) return setAutoError(r.error);
    onChange({ ...data, autoSend: !data.autoSend });
  };

  const openHandoffs = data.handoffs.filter((h) => h.status === "new" || h.status === "contacted");
  const [showAllHandoffs, setShowAllHandoffs] = useState(false);
  const handoffsShown = showAllHandoffs ? data.handoffs : openHandoffs;

  return (
    <div className="space-y-3">
      {data.handoffs.length > 0 && (
        <section aria-labelledby="ready-to-book" className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="ready-to-book" className="text-lg font-extrabold">
              Ready to book <span className="text-yellow-400">{openHandoffs.length}</span>
            </h3>
            <button type="button" onClick={() => setShowAllHandoffs((v) => !v)} className="text-sm font-bold text-slate-400 hover:text-white">
              {showAllHandoffs ? "Show open only" : `Show all ${data.handoffs.length}`}
            </button>
          </div>
          <p className="text-sm text-slate-400">People we talked with who want totes. Reach out the way they asked.</p>
          {handoffsShown.length ? (
            <ul className="space-y-2">
              {handoffsShown.map((h) => (
                <HandoffCard
                  key={h.id}
                  handoff={h}
                  onStatus={async (s) => {
                    const ok = (await setMyHandoffStatus(h.id, s)).ok;
                    if (ok) onChange({ ...data, handoffs: data.handoffs.map((x) => (x.id === h.id ? { ...x, status: s } : x)) });
                    return ok;
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-700 p-4 text-center text-sm text-slate-400">All caught up.</p>
          )}
        </section>
      )}

      <div className="grid grid-cols-3 gap-2">
        {KINDS.map((k) => {
          const fresh = data.leads.filter((l) => l.kind === k && l.status === "new").length;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-2xl border p-3 text-left ${kind === k ? "border-yellow-400/60 bg-slate-900" : "border-slate-800 bg-slate-900/60 hover:border-slate-600"}`}
            >
              <span className={`block text-2xl font-black ${fresh ? "text-yellow-400" : ""}`}>{fresh}</span>
              <span className="block text-xs text-slate-400">New {KIND_LABEL[k].toLowerCase()}</span>
            </button>
          );
        })}
      </div>

      {kind === "listing_agent" && data.enabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Email new listing agents for me</p>
            <p className="text-xs text-slate-400">
              {data.autoSend
                ? "On: each new agent with a public email gets your note as soon as we find them, up to 10 a day. Replies come to your contact email."
                : "Off: notes wait here for you to read and send."}
            </p>
            {autoError && <p className="mt-1 text-xs text-red-400">{autoError}</p>}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.autoSend}
            aria-label="Email new listing agents for me"
            disabled={autoBusy}
            onClick={toggleAuto}
            className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition ${data.autoSend ? "bg-yellow-400" : "bg-slate-700"} disabled:opacity-60`}
          >
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${data.autoSend ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      )}

      {data.reachingOut > 0 && (
        <p className="rounded-xl bg-slate-900 px-3 py-2 text-sm text-slate-300">
          Storage Network is reaching out to {data.reachingOut} more {data.reachingOut === 1 ? "lead" : "leads"} for you. Each one shows up here once we have.
        </p>
      )}

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(["new", "contacted", "converted", "dismissed", "all"] as const).map((s) => {
          const n = s === "all" ? ofKind.length : ofKind.filter((l) => l.status === s).length;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${status === s ? "bg-slate-200 text-slate-950" : "bg-slate-900 text-slate-400 hover:text-white"}`}
            >
              {s === "all" ? "All" : MAX_LEAD_STATUS_LABEL[s]} {n}
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-center">
          <Megaphone className="mx-auto h-5 w-5 text-yellow-400/70" />
          <p className="mt-2 font-bold">{ofKind.length ? "Nothing here." : kind === "listing_agent" ? "No listing agents yet" : kind === "audience" ? "No one to reach yet" : "No moving leads yet"}</p>
          {!ofKind.length && (
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-400">
              {kind === "listing_agent"
                ? "When a realtor posts a new listing in an area you deliver to, they show up here. Storage Network comments for you and you get an email ready to send."
                : kind === "audience"
                  ? "People near you who could use totes soon (renovating, clearing a home, starting college) and places that could send you customers. Storage Network reaches out for you."
                  : "When someone near you posts that they're moving or need boxes, it shows up here, and Storage Network replies for you."}
            </p>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((l) => (
            <MaxLeadCard key={l.id} lead={l} onStatus={(s) => changeStatus(l, s)} onSend={(e) => send(l, e)} />
          ))}
        </ul>
      )}
    </div>
  );
}
