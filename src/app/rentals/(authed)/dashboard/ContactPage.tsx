"use client";

// One contact. Set up for right after a call: where it stands, when to try
// again, what they said. Their details are below, folded away once filled in.

import { useState } from "react";
import { ChevronRight, Mail, MessageSquare, Phone } from "lucide-react";
import { deleteMyContact, saveMyContact } from "@/app/actions/tote-ops";
import type { ToteDiscount } from "@/lib/tote-discounts";
import { CONTACT_KINDS, CONTACT_KIND_LABEL, CONTACT_STAGES, CONTACT_STAGE_LABEL, type ContactInput, type SalesContact } from "@/lib/tote-sales";
import { reachBtn, smsHref, telHref, weekDay } from "./area-ui";
import { input, label, SaveBar, type SaveNote } from "./settings-ui";

const choice = (on: boolean) =>
  `min-h-11 rounded-xl px-3.5 text-sm font-bold ${on ? "bg-white text-slate-950" : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"}`;
const box = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5";

const plus = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const SOON = [
  ["Tomorrow", 1],
  ["In 3 days", 3],
  ["In a week", 7],
  ["In a month", 30],
] as const;

const FIELDS = ["name", "company", "kind", "stage", "email", "phone", "discount_code", "next_follow_up", "notes"] as const;
const same = (a: ContactInput, b: ContactInput) => FIELDS.every((k) => (a[k] ?? "") === (b[k] ?? ""));

export default function ContactPage({
  contact,
  draft,
  onDraft,
  heading,
  codes,
  today,
  onSaved,
  onDeleted,
}: {
  /** Null: a new one */
  contact: SalesContact | null;
  /** Typed earlier and not saved, or filled in from a customer */
  draft?: ContactInput;
  onDraft: (d: ContactInput | null) => void;
  heading: React.Ref<HTMLHeadingElement>;
  codes: ToteDiscount[];
  today: string;
  onSaved: (c: SalesContact) => void;
  onDeleted: (id: string) => void;
}) {
  const start: ContactInput = contact ?? { name: "", kind: "realtor", stage: "lead" };
  const [f, setF] = useState<ContactInput>(draft ?? start);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const dirty = !same(f, start);
  const patch = (p: Partial<ContactInput>) => {
    const next = { ...f, ...p };
    setF(next);
    setNote(null);
    onDraft(same(next, start) ? null : next);
  };
  const set = (k: keyof ContactInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => patch({ [k]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const res = await saveMyContact(f).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    onDraft(null);
    onSaved(res.contact);
  };
  const remove = async () => {
    if (!contact || !window.confirm(`Remove ${contact.name} from your contacts?`)) return;
    setBusy(true);
    const res = await deleteMyContact(contact.id).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    onDraft(null);
    onDeleted(contact.id);
  };

  const details = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={label}>Name</span>
          <input className={input} value={f.name ?? ""} onChange={set("name")} maxLength={80} autoComplete="off" />
        </label>
        <label>
          <span className={label}>Company</span>
          <input className={input} value={f.company ?? ""} onChange={set("company")} maxLength={80} autoComplete="off" />
        </label>
        <label>
          <span className={label}>Phone</span>
          <input className={input} type="tel" value={f.phone ?? ""} onChange={set("phone")} maxLength={30} autoComplete="off" />
        </label>
        <label>
          <span className={label}>Email</span>
          <input className={input} type="email" value={f.email ?? ""} onChange={set("email")} maxLength={120} autoComplete="off" />
        </label>
        <label>
          <span className={label}>Type</span>
          <select className={input} value={f.kind ?? "other"} onChange={set("kind")}>
            {CONTACT_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONTACT_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        {(codes.length > 0 || f.discount_code) && (
          <label>
            <span className={label}>Their discount code</span>
            <select className={input} value={f.discount_code ?? ""} onChange={set("discount_code")}>
              <option value="">None</option>
              {f.discount_code && !codes.some((d) => d.code === f.discount_code) && <option value={f.discount_code}>{f.discount_code}</option>}
              {codes.map((d) => (
                <option key={d.id} value={d.code}>
                  {d.code}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {codes.length === 0 && <p className="text-sm text-slate-400">Want to see who sends each booking? Make a discount code for them in Pricing.</p>}
    </div>
  );

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div>
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-black outline-none">
          {contact ? contact.name : "New contact"}
        </h1>
        {contact && <p className="mt-0.5 text-sm text-slate-400">{[CONTACT_KIND_LABEL[contact.kind], contact.company].filter(Boolean).join(", ")}</p>}
      </div>

      {contact && (contact.phone || contact.email) && (
        <div className="flex gap-2">
          {contact.phone && (
            <>
              <a href={telHref(contact.phone)} className={reachBtn}>
                <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> Call
              </a>
              <a href={smsHref(contact.phone)} className={reachBtn}>
                <MessageSquare className="h-4 w-4 text-yellow-400" aria-hidden /> Text
              </a>
            </>
          )}
          {contact.email && (
            <a href={`mailto:${contact.email}`} className={reachBtn}>
              <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> Email
            </a>
          )}
        </div>
      )}

      {!contact && <div className={box}>{details}</div>}

      <div className={`${box} space-y-5`}>
        <fieldset>
          <legend className={label}>Where it stands</legend>
          <div className="flex flex-wrap gap-2">
            {CONTACT_STAGES.map((s) => (
              <button key={s} type="button" aria-pressed={f.stage === s} onClick={() => patch({ stage: s })} className={choice(f.stage === s)}>
                {CONTACT_STAGE_LABEL[s]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className={label}>
            Follow up{" "}
            <span className={f.next_follow_up && f.next_follow_up <= today ? "text-amber-300" : "text-slate-400"}>
              {f.next_follow_up ? (f.next_follow_up < today ? `was due ${weekDay(f.next_follow_up)}` : f.next_follow_up === today ? "today" : weekDay(f.next_follow_up)) : "not set"}
            </span>
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SOON.map(([t, n]) => {
              const d = plus(today, n);
              return (
                <button key={t} type="button" aria-pressed={f.next_follow_up === d} onClick={() => patch({ next_follow_up: f.next_follow_up === d ? "" : d })} className={choice(f.next_follow_up === d)}>
                  {t}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input className={`${input} min-w-0 flex-1 [color-scheme:dark]`} type="date" aria-label="Or pick a day" value={f.next_follow_up ?? ""} onChange={set("next_follow_up")} />
            {f.next_follow_up && (
              <button type="button" onClick={() => patch({ next_follow_up: "" })} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-slate-300 hover:bg-slate-800">
                Clear
              </button>
            )}
          </div>
        </fieldset>
        <label className="block">
          <span className={label}>Notes</span>
          <textarea className={`${input} min-h-24`} value={f.notes ?? ""} onChange={set("notes")} maxLength={2000} rows={3} placeholder="Met at the open house. Lists 4 or 5 homes a month." />
        </label>
      </div>

      {contact && (
        <details className="group rounded-2xl border border-slate-800 bg-slate-900/60">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
            Name, phone and other details
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          </summary>
          <div className="px-4 pb-4 sm:px-5">{details}</div>
        </details>
      )}

      {contact && (
        <button type="button" onClick={remove} disabled={busy} className="min-h-11 text-sm font-semibold text-red-300 hover:text-red-200 disabled:opacity-60">
          Remove this contact
        </button>
      )}
      <SaveBar busy={busy} dirty={dirty} note={note} text={contact ? "Save" : "Add contact"} />
    </form>
  );
}
