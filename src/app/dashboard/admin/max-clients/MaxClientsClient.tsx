"use client";

import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Mail, Plus } from "lucide-react";
import { emailMaxClientLink, listMaxClients, saveMaxClient, type MaxClient, type MaxClientInput } from "@/app/actions/admin-max-clients";
import { MAX_CLIENT_PRICE_LABEL } from "@/lib/max-clients";

const field = "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-yellow-400";
const blank: MaxClientInput = { name: "", email: "", phone: "", website: "", homeZip: "", radiusMiles: 15, fromPrice: "", billing: "paid", paused: false, notes: "" };

function CopyLink({ link }: { link: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard?.writeText(link).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        })
      }
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700"
    >
      {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : "Copy their private link"}
    </button>
  );
}

function EmailLink({ id }: { id: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | string>("idle");
  return (
    <button
      type="button"
      disabled={state === "sending"}
      onClick={async () => {
        setState("sending");
        const r = await emailMaxClientLink(id).catch(() => ({ ok: false as const, error: "Something went wrong." }));
        setState(r.ok ? "sent" : r.error);
      }}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700 disabled:opacity-60"
    >
      {state === "sent" ? <Check className="h-4 w-4 text-emerald-400" /> : <Mail className="h-4 w-4" />}
      {state === "sending" ? "Sending…" : state === "sent" ? "Emailed" : state === "idle" ? "Email them their link" : state}
    </button>
  );
}

function ClientForm({ value, onCancel, onSaved }: { value: MaxClientInput; onCancel: () => void; onSaved: () => void }) {
  const [v, setV] = useState(value);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const set = <K extends keyof MaxClientInput>(k: K, x: MaxClientInput[K]) => setV((p) => ({ ...p, [k]: x }));

  return (
    <form
      className="mt-4 space-y-3 rounded-2xl border border-yellow-400/40 bg-slate-900/60 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await saveMaxClient(v);
          if (r.ok && r.note) window.alert(r.note);
          if (r.ok) onSaved();
          else setError(r.error);
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Business name</span>
          <input required value={v.name} onChange={(e) => set("name", e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Email for leads</span>
          <input required type="email" value={v.email} onChange={(e) => set("email", e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Phone</span>
          <input type="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Website (where people book)</span>
          <input value={v.website} onChange={(e) => set("website", e.target.value)} placeholder="totes4u.com" className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Home ZIP</span>
          <input required inputMode="numeric" maxLength={5} value={v.homeZip} onChange={(e) => set("homeZip", e.target.value.replace(/\D/g, ""))} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Delivers within (miles)</span>
          <input type="number" min={1} max={100} value={v.radiusMiles} onChange={(e) => set("radiusMiles", Number(e.target.value))} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-bold text-slate-300">Packages start at ($, optional)</span>
          <input inputMode="decimal" value={v.fromPrice} onChange={(e) => set("fromPrice", e.target.value)} placeholder="99" className={field} />
        </label>
      </div>
      <fieldset className="text-sm">
        <legend className="mb-1 font-bold text-slate-300">Billing</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <label className="inline-flex items-center gap-2">
            <input type="radio" name="billing" checked={v.billing === "paid"} onChange={() => set("billing", "paid")} className="h-5 w-5" /> They pay {MAX_CLIENT_PRICE_LABEL}
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="radio" name="billing" checked={v.billing === "free"} onChange={() => set("billing", "free")} className="h-5 w-5" /> Free
          </label>
          {v.billing === "free" && (
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={v.paused} onChange={(e) => set("paused", e.target.checked)} className="h-5 w-5" /> Paused
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {v.billing === "paid"
            ? "They start on their private page with a card through Stripe. Grokbot begins once they've paid, and stops if the subscription lapses."
            : "On right away, no charge. Pause it here any time."}
        </p>
      </fieldset>
      <label className="block text-sm">
        <span className="mb-1 block font-bold text-slate-300">Notes (only admins see these)</span>
        <textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Free for the first 3 months; prefers calls" className={field} />
      </label>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="min-h-10 rounded-lg bg-yellow-400 px-4 text-sm font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {pending ? "Saving…" : value.id ? "Save changes" : "Add client"}
        </button>
        <button type="button" onClick={onCancel} className="min-h-10 rounded-lg px-4 text-sm font-bold text-slate-400 hover:bg-slate-800">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function MaxClientsClient({ initial }: { initial: MaxClient[] }) {
  const [clients, setClients] = useState(initial);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const reload = async () => {
    setClients(await listMaxClients());
    setEditing(null);
  };
  const toInput = (c: MaxClient): MaxClientInput => ({
    id: c.id,
    name: c.name,
    email: c.email ?? "",
    phone: c.phone ?? "",
    website: c.website ?? "",
    homeZip: c.homeZip ?? "",
    radiusMiles: c.radiusMiles,
    fromPrice: c.fromPrice,
    billing: c.billing,
    paused: c.paused,
    notes: c.notes,
  });

  return (
    <div className="mt-8">
      {editing === "new" ? (
        <ClientForm value={blank} onCancel={() => setEditing(null)} onSaved={reload} />
      ) : (
        <button type="button" onClick={() => setEditing("new")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-extrabold text-slate-950 hover:bg-yellow-300">
          <Plus className="h-4 w-4" /> Add a client
        </button>
      )}

      {clients.length === 0 && editing !== "new" && <p className="mt-6 text-sm text-slate-400">No clients yet.</p>}
      <ul className="mt-6 space-y-3">
        {clients.map((c) => (
          <li key={c.id} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold">{c.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.active ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-400"}`}>{c.billingLabel}</span>
              <span className="text-sm text-slate-400">
                {[c.city && c.state ? `${c.city}, ${c.state}` : null, `${c.zipCount} ZIPs`, c.email].filter(Boolean).join(", ")}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-300">
              This week: {c.week.found} found, {c.week.reached} talked with, {c.week.handedOff} handed off, {c.week.booked} booked.
            </p>
            {c.notes && <p className="mt-1 text-sm text-slate-500">{c.notes}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyLink link={c.link} />
              <EmailLink id={c.id} />
              <a href={c.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">
                <ExternalLink className="h-4 w-4" /> Open their page
              </a>
              <button type="button" onClick={() => setEditing(editing === c.id ? null : c.id)} className="min-h-9 rounded-lg px-3 text-sm font-bold text-slate-400 hover:bg-slate-800">
                {editing === c.id ? "Close" : "Edit"}
              </button>
            </div>
            {editing === c.id && <ClientForm value={toInput(c)} onCancel={() => setEditing(null)} onSaved={reload} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
