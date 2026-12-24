"use client";

import { useState } from "react";
import { type MaxLead, type MaxLeadKind, type MaxLeadStatus } from "@/lib/max-leads";
import { sendMyMaxLeadEmail, setMyHandoffStatus, setMyMaxLeadStatus, setMyMaxLeadsAutoSend, type MyMaxLeads } from "@/app/actions/max-leads";
import HandoffCard from "@/components/max/HandoffCard";
import { groupTitle, list, moreBtn } from "./area-ui";
import MaxLeadCard from "./MaxLeadCard";

// MAX leads, by whose move it is: yours, ours, or done. Someone ready to
// book comes before everything. Each lead is one line until it's opened.

const KIND_LABEL: Record<MaxLeadKind, string> = { listing_agent: "Listing agents", moving_post: "Moving soon", audience: "People to reach" };
const KINDS: MaxLeadKind[] = ["moving_post", "listing_agent", "audience"];

type Side = "you" | "us" | "done";
const SIDE_LABEL: Record<Side, string> = { you: "For you", us: "In progress", done: "Done" };

/** New to the business, or pointed to them: theirs to follow up */
export const yourTurn = (l: MaxLead) => l.status === "new" || (l.status === "contacted" && l.reply_via === "business");
const sideOf = (l: MaxLead): Side => (yourTurn(l) ? "you" : l.status === "contacted" ? "us" : "done");
const SHOWN = 10;

export default function MaxLeadsPanel({ data, onChange }: { data: MyMaxLeads; onChange: (next: MyMaxLeads) => void }) {
  const [side, setSide] = useState<Side>(() => (data.leads.some(yourTurn) || !(data.reachingOut || data.leads.some((l) => sideOf(l) === "us")) ? "you" : "us"));
  const [all, setAll] = useState<string[]>([]);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoError, setAutoError] = useState("");

  const shown = data.leads.filter((l) => sideOf(l) === side);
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
    <div className="space-y-5">
      {data.handoffs.length > 0 && (
        <section aria-labelledby="ready-to-book" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id="ready-to-book" className={openHandoffs.length ? "text-sm font-semibold text-amber-300" : "text-sm font-semibold text-slate-400"}>
              Ready to book <span className="tabular-nums">{openHandoffs.length}</span>
            </h2>
            {data.handoffs.length > openHandoffs.length && (
              <button type="button" onClick={() => setShowAllHandoffs((v) => !v)} className="-my-2 min-h-11 text-sm font-semibold text-yellow-400">
                {showAllHandoffs ? "Show open only" : `Show all ${data.handoffs.length}`}
              </button>
            )}
          </div>
          {handoffsShown.length > 0 ? (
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
            <p className="rounded-2xl bg-slate-900 px-3.5 py-4 text-sm text-slate-400">You&apos;ve answered everyone.</p>
          )}
        </section>
      )}

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1" role="group" aria-label="Show">
        {(["you", "us", "done"] as const).map((s) => {
          const n = data.leads.filter((l) => sideOf(l) === s).length;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={side === s}
              onClick={() => setSide(s)}
              className={`min-h-10 rounded-lg text-sm font-bold ${side === s ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
            >
              {SIDE_LABEL[s]}
              {n > 0 && <span className="tabular-nums"> {n}</span>}
            </button>
          );
        })}
      </div>

      {side === "us" && (shown.length > 0 || data.reachingOut > 0) && (
        <p className="text-sm text-slate-300">
          {shown.some((l) => l.replied_at) && "Where it says Talking, we're messaging them for you. When they're ready, they move to Ready to book. "}
          {data.reachingOut > 0 && `${data.reachingOut} more ${data.reachingOut === 1 ? "is" : "are"} next in line.`}
        </p>
      )}

      {shown.length === 0
        ? !(side === "us" && data.reachingOut > 0) && (
            <div className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">
              <p className="text-base font-bold text-white">{side === "you" ? "Nothing for you to do" : side === "us" ? "No one yet" : "Nothing here yet"}</p>
              <p className="mt-1">
                {side === "you"
                  ? "We look for people moving near you and realtors with new listings. The ones to answer yourself show up here."
                  : side === "us"
                    ? "People we're talking with, and ones you've contacted, show up here."
                    : "Leads you mark converted or dismiss go here."}
              </p>
            </div>
          )
        : KINDS.map((k) => {
            const items = shown.filter((l) => l.kind === k);
            if (!items.length) return null;
            const key = side + k;
            const some = all.includes(key) || items.length <= SHOWN + 1 ? items : items.slice(0, SHOWN);
            return (
              <section key={key} aria-labelledby={`k-${k}`}>
                <h2 id={`k-${k}`} className={groupTitle}>
                  {KIND_LABEL[k]} <span className="tabular-nums">{items.length}</span>
                </h2>
                <ul className={list}>
                  {some.map((l) => (
                    <MaxLeadCard key={l.id} lead={l} showStatus={side === "done"} onStatus={(s) => changeStatus(l, s)} onSend={(e) => send(l, e)} />
                  ))}
                  {some.length < items.length && (
                    <li>
                      <button type="button" onClick={() => setAll((x) => [...x, key])} className={moreBtn}>
                        Show all {items.length}
                      </button>
                    </li>
                  )}
                </ul>
              </section>
            );
          })}

      {data.enabled && (
        <div className="flex items-center gap-3 rounded-2xl bg-slate-900 p-3.5">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Email new listing agents for me</p>
            <p className="text-sm text-slate-400">
              {data.autoSend ? "Up to 10 a day, as soon as we find them. Replies come to your contact email." : "Off: each note waits here for you to read and send."}
            </p>
            {autoError && (
              <p className="mt-1 text-sm text-red-400" role="alert">
                {autoError}
              </p>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.autoSend}
            aria-label="Email new listing agents for me"
            disabled={autoBusy}
            onClick={toggleAuto}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${data.autoSend ? "bg-yellow-400" : "bg-slate-700"} disabled:opacity-60`}
          >
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${data.autoSend ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      )}
    </div>
  );
}
