"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Phone, Plus, Tag, Trash2, UserPlus } from "lucide-react";
import { deleteMyContact, listMyContacts, saveMyContact } from "@/app/actions/tote-ops";
import { listMyDiscounts, type ToteBusinessBooking } from "@/app/actions/tote-business";
import { getMyMaxLeads, type MyMaxLeads } from "@/app/actions/max-leads";
import MaxLeadsPanel from "./MaxLeadsPanel";
import { formatCents } from "@/lib/tote-business";
import type { ToteDiscount } from "@/lib/tote-discounts";
import {
  CONTACT_KINDS,
  CONTACT_KIND_LABEL,
  CONTACT_STAGES,
  CONTACT_STAGE_LABEL,
  customersFromBookings,
  type ContactInput,
  type ContactStage,
  type SalesContact,
} from "@/lib/tote-sales";

// Sales: the realtors, leasing offices and movers who send customers your
// way, where each one stands, and who to follow up with. Plus everyone
// who's already booked.

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const label = "mb-1 block text-xs font-bold text-slate-400";

const STAGE_STYLE: Record<ContactStage, string> = {
  lead: "bg-slate-800 text-slate-300",
  contacted: "bg-sky-400/15 text-sky-300",
  talking: "bg-yellow-400/15 text-yellow-300",
  partner: "bg-emerald-400/15 text-emerald-300",
  lost: "bg-slate-800/60 text-slate-500",
};

const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;

export default function SalesPanel({ bookings }: { bookings: ToteBusinessBooking[] }) {
  const [view, setView] = useState<"contacts" | "customers" | "max">("contacts");
  // MAX Marketing leads: a tab when it's on (or there are leads from before)
  const [max, setMax] = useState<MyMaxLeads | null>(null);
  const [contacts, setContacts] = useState<SalesContact[] | null>(null);
  const [codes, setCodes] = useState<ToteDiscount[]>([]);
  const [stage, setStage] = useState<ContactStage | "all" | "due">("all");
  const [editing, setEditing] = useState<ContactInput | null>(null);

  useEffect(() => {
    listMyContacts()
      .then(setContacts)
      .catch(() => setContacts([]));
    listMyDiscounts()
      .then(setCodes)
      .catch(() => {});
    getMyMaxLeads()
      .then(setMax)
      .catch(() => {});
  }, []);
  const showMax = !!max && (max.enabled || max.leads.length > 0);
  const maxNew = max?.leads.filter((l) => l.status === "new").length ?? 0;

  const today = isoToday();
  const customers = useMemo(() => customersFromBookings(bookings), [bookings]);
  const list = contacts ?? [];
  const due = list.filter((c) => c.next_follow_up && c.next_follow_up <= today && c.stage !== "lost");
  const shown = (stage === "all" ? list : stage === "due" ? due : list.filter((c) => c.stage === stage)).slice().sort((a, b) => {
    // Follow-ups first, soonest on top; then most recently touched
    const fa = a.next_follow_up ?? "9999";
    const fb = b.next_follow_up ?? "9999";
    return fa === fb ? b.updated_at.localeCompare(a.updated_at) : fa.localeCompare(fb);
  });
  const usesOf = (code: string | null) => (code ? codes.find((d) => d.code === code)?.uses : undefined);

  const saved = (c: SalesContact) => {
    setContacts((all) => [c, ...(all ?? []).filter((x) => x.id !== c.id)]);
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[
          [String(due.length), "Follow up today", "due"],
          [String(list.filter((c) => c.stage === "partner").length), "Partners", "partner"],
          [String(customers.length), "Customers", "customers"],
        ].map(([n, k, go]) => (
          <button
            key={k}
            type="button"
            onClick={() => (go === "customers" ? setView("customers") : (setView("contacts"), setStage(go as ContactStage | "due")))}
            className={`${card} text-left hover:border-slate-600`}
          >
            <span className={`block text-2xl font-black ${go === "due" && due.length ? "text-yellow-400" : ""}`}>{n}</span>
            <span className="block text-xs text-slate-400">{k}</span>
          </button>
        ))}
      </div>

      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {(showMax ? (["contacts", "customers", "max"] as const) : (["contacts", "customers"] as const)).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold ${view === v ? "bg-white text-slate-950" : "bg-slate-900 text-slate-400"}`}
          >
            {v === "contacts" ? "Contacts" : v === "customers" ? "Customers" : "MAX leads"}
            {v === "max" && maxNew > 0 && <span className="rounded-full bg-yellow-400 px-1.5 text-[11px] font-black text-slate-950">{maxNew}</span>}
          </button>
        ))}
        {view === "contacts" && !editing && (
          <button
            type="button"
            onClick={() => setEditing({ name: "", kind: "realtor", stage: "lead" })}
            className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-yellow-400 px-3 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300"
          >
            <Plus className="h-4 w-4" /> Add contact
          </button>
        )}
      </div>

      {view === "contacts" && (
        <>
          {editing && <ContactForm key={editing.id ?? "new"} initial={editing} codes={codes} onSaved={saved} onCancel={() => setEditing(null)} onDeleted={(id) => (setContacts((all) => (all ?? []).filter((x) => x.id !== id)), setEditing(null))} />}

          {list.length > 0 && (
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {(["all", "due", ...CONTACT_STAGES] as const).map((s) => {
                const n = s === "all" ? list.length : s === "due" ? due.length : list.filter((c) => c.stage === s).length;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStage(s)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${stage === s ? "bg-slate-200 text-slate-950" : "bg-slate-900 text-slate-400 hover:text-white"}`}
                  >
                    {s === "all" ? "All" : s === "due" ? "Follow up" : CONTACT_STAGE_LABEL[s]} {n}
                  </button>
                );
              })}
            </div>
          )}

          {contacts === null ? (
            <div className="flex justify-center py-8 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : list.length === 0 ? (
            !editing && (
            <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-center">
              <p className="font-bold">Who sends you moves?</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-400">
                Add five realtors and two leasing offices near you. Give each a discount code so you can see who sends bookings.
              </p>
            </div>
            )
          ) : shown.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-400">No one here.</p>
          ) : (
            <ul className="space-y-2">
              {shown.map((c) => {
                const late = c.next_follow_up && c.next_follow_up <= today && c.stage !== "lost";
                const uses = usesOf(c.discount_code);
                return (
                  <li key={c.id} className={`${card} flex flex-col gap-2 sm:flex-row sm:items-center`}>
                    <button type="button" onClick={() => setEditing(c)} className="min-w-0 flex-1 text-left">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold">{c.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STAGE_STYLE[c.stage]}`}>{CONTACT_STAGE_LABEL[c.stage]}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-slate-400">
                        {[CONTACT_KIND_LABEL[c.kind], c.company].filter(Boolean).join(", ")}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {c.next_follow_up && (
                          <span className={late ? "font-bold text-yellow-400" : "text-slate-400"}>
                            {late ? (c.next_follow_up < today ? `Follow up (was ${nice(c.next_follow_up)})` : "Follow up today") : `Follow up ${nice(c.next_follow_up)}`}
                          </span>
                        )}
                        {c.discount_code && (
                          <span className="flex items-center gap-1 text-slate-400">
                            <Tag className="h-3 w-3" /> {c.discount_code}
                            {uses !== undefined && ` sent ${uses} ${uses === 1 ? "booking" : "bookings"}`}
                          </span>
                        )}
                      </span>
                    </button>
                    <span className="flex gap-2">
                      {c.phone && (
                        <a href={tel(c.phone)} aria-label={`Call ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-yellow-400 hover:bg-slate-700">
                          <Phone className="h-4 w-4" />
                        </a>
                      )}
                      {c.email && (
                        <a href={`mailto:${c.email}`} aria-label={`Email ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-yellow-400 hover:bg-slate-700">
                          <Mail className="h-4 w-4" />
                        </a>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {view === "max" && max && <MaxLeadsPanel data={max} onChange={setMax} />}

      {view === "customers" &&
        (customers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-center text-sm text-slate-400">Customers show up here after their first confirmed booking.</div>
        ) : (
          <ul className="space-y-2">
            {customers.map((c) => {
              const known = list.some((x) => x.email === c.email);
              return (
                <li key={c.email} className={`${card} flex flex-col gap-2 sm:flex-row sm:items-center`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold">{c.name}</p>
                    <p className="text-sm text-slate-400">
                      {c.bookings} {c.bookings === 1 ? "move" : "moves"}, {formatCents(c.spentCents)}, last {nice(c.lastMove)}
                    </p>
                  </div>
                  <span className="flex gap-2">
                    {c.phone && (
                      <a href={tel(c.phone)} aria-label={`Call ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-yellow-400 hover:bg-slate-700">
                        <Phone className="h-4 w-4" />
                      </a>
                    )}
                    <a href={`mailto:${c.email}`} aria-label={`Email ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-yellow-400 hover:bg-slate-700">
                      <Mail className="h-4 w-4" />
                    </a>
                    {!known && (
                      <button
                        type="button"
                        onClick={() => {
                          setView("contacts");
                          setEditing({ name: c.name, email: c.email, phone: c.phone, kind: "customer", stage: "partner", notes: `Booked ${c.bookings}×, last ${nice(c.lastMove)}. Ask for a referral.` });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="flex h-10 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-semibold hover:bg-slate-700"
                      >
                        <UserPlus className="h-4 w-4" /> Add
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}

function ContactForm({
  initial,
  codes,
  onSaved,
  onCancel,
  onDeleted,
}: {
  initial: ContactInput;
  codes: ToteDiscount[];
  onSaved: (c: SalesContact) => void;
  onCancel: () => void;
  onDeleted: (id: string) => void;
}) {
  const [f, setF] = useState<ContactInput>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof ContactInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await saveMyContact(f).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else onSaved(res.contact);
  };
  const remove = async () => {
    if (!f.id || !window.confirm(`Remove ${f.name}?`)) return;
    setBusy(true);
    const res = await deleteMyContact(f.id).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else onDeleted(f.id);
  };

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-yellow-400/50 bg-slate-900/60 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={label}>Name</span>
          <input className={input} value={f.name ?? ""} onChange={set("name")} required maxLength={80} autoFocus={!f.id} />
        </label>
        <label>
          <span className={label}>Company</span>
          <input className={input} value={f.company ?? ""} onChange={set("company")} maxLength={80} placeholder="Keller Realty" />
        </label>
        <label>
          <span className={label}>Phone</span>
          <input className={input} type="tel" value={f.phone ?? ""} onChange={set("phone")} maxLength={30} />
        </label>
        <label>
          <span className={label}>Email</span>
          <input className={input} type="email" value={f.email ?? ""} onChange={set("email")} maxLength={120} />
        </label>
      </div>
      <div>
        <span className={label}>Who they are</span>
        <div className="flex flex-wrap gap-1.5">
          {CONTACT_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setF({ ...f, kind: k })}
              aria-pressed={f.kind === k}
              className={`rounded-full px-3 py-1 text-xs font-bold ${f.kind === k ? "bg-slate-200 text-slate-950" : "bg-slate-800 text-slate-400 hover:text-white"}`}
            >
              {CONTACT_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className={label}>Where it stands</span>
        <div className="flex flex-wrap gap-1.5">
          {CONTACT_STAGES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setF({ ...f, stage: s })}
              aria-pressed={f.stage === s}
              className={`rounded-full px-3 py-1 text-xs font-bold ${f.stage === s ? STAGE_STYLE[s] + " ring-1 ring-current" : "bg-slate-800 text-slate-400 hover:text-white"}`}
            >
              {CONTACT_STAGE_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={label}>Follow up on</span>
          <input className={input} type="date" value={f.next_follow_up ?? ""} onChange={set("next_follow_up")} />
        </label>
        <label>
          <span className={label}>Their discount code</span>
          <select className={input} value={f.discount_code ?? ""} onChange={set("discount_code")}>
            <option value="">None</option>
            {codes.map((d) => (
              <option key={d.id} value={d.code}>
                {d.code}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className={label}>Notes</span>
        <textarea className={`${input} min-h-[4.5rem]`} value={f.notes ?? ""} onChange={set("notes")} maxLength={2000} rows={3} placeholder="Met at the open house. Lists 4–5 homes a month." />
      </label>
      {codes.length === 0 && <p className="text-xs text-slate-500">Make discount codes in Pricing to track which partner sends each booking.</p>}
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <div className="flex items-center gap-2 border-t border-slate-800 pt-3">
        {f.id && (
          <button type="button" onClick={remove} disabled={busy} className="mr-auto flex items-center gap-1 text-sm text-slate-500 hover:text-red-400">
            <Trash2 className="h-4 w-4" /> Remove
          </button>
        )}
        <button type="button" onClick={onCancel} className={`${f.id ? "" : "ml-auto"} rounded-lg px-3 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800`}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
      </div>
    </form>
  );
}
