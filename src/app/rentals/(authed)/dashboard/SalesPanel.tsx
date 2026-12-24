"use client";

// Sales: who to call today first, then three lists (contacts, customers,
// MAX leads), each on its own page. A contact opens on its own page too,
// set up for right after a call: where it stands, when to try again, notes.
// Addresses: ?tab=sales#contacts, #customers, #leads, #new, #c-<id>

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Loader2, Mail, Megaphone, MessageSquare, Phone, Plus, Users, UserPlus, Handshake, type LucideIcon } from "lucide-react";
import { listMyContacts } from "@/app/actions/tote-ops";
import { listMyDiscounts, type ToteBusinessBooking } from "@/app/actions/tote-business";
import { getMyMaxLeads, type MyMaxLeads } from "@/app/actions/max-leads";
import { formatCents } from "@/lib/tote-business";
import type { ToteDiscount } from "@/lib/tote-discounts";
import { CONTACT_KIND_LABEL, CONTACT_STAGE_LABEL, customersFromBookings, followUps, type ContactInput, type ContactStage, type CustomerSummary, type SalesContact, type SalesGlance } from "@/lib/tote-sales";
import { AreaBar, barAction, groupTitle, list, localToday, moreBtn, reachBtn, row, search, shortDay, smsHref, telHref, usePlace } from "./area-ui";
import ContactPage from "./ContactPage";
import MaxLeadsPanel, { yourTurn } from "./MaxLeadsPanel";

/** On the contacts page, warmest first */
const STAGE_ORDER: ContactStage[] = ["partner", "talking", "contacted", "lead", "lost"];
const STAGE_GROUP: Record<ContactStage, string> = { partner: "Partners", talking: "Talking", contacted: "Reached out", lead: "Leads", lost: "Not now" };
const PAGE_TITLE: Record<string, string> = { contacts: "Contacts", customers: "Customers", leads: "MAX leads" };

// Typed and not saved: kept if they step away from the page (until a reload)
const drafts = new Map<string, ContactInput>();
/** The new contact was filled in from a customer: a blank one is still blank */
let fromCustomer = false;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const who = (c: SalesContact) => [CONTACT_KIND_LABEL[c.kind], c.company].filter(Boolean).join(", ");

export default function SalesPanel({
  bookings,
  page,
  from,
  onPage,
  onBack,
  onHome,
  onGlance,
}: {
  bookings: ToteBusinessBooking[];
  page: string | null;
  /** The page inside Sales they opened this one from */
  from: string | null;
  onPage: (id: string) => void;
  onBack: () => void;
  onHome: () => void;
  /** Keeps the home tile in step */
  onGlance: (g: Partial<SalesGlance>) => void;
}) {
  const [max, setMax] = useState<MyMaxLeads | null>(null);
  const [contacts, setContacts] = useState<SalesContact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [codes, setCodes] = useState<ToteDiscount[]>([]);
  const [toast, setToast] = useState("");
  const [allDue, setAllDue] = useState(false);
  const load = () => {
    setFailed(false);
    listMyContacts()
      .then(setContacts)
      .catch(() => setFailed(true));
  };
  useEffect(() => {
    load();
    listMyDiscounts()
      .then(setCodes)
      .catch(() => {});
    getMyMaxLeads()
      .then(setMax)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (contacts) onGlance({ contacts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts]);
  useEffect(() => {
    if (max) onGlance({ ready: max.handoffs.filter((h) => h.status === "new").length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const [today] = useState(localToday);
  const customers = useMemo(() => customersFromBookings(bookings), [bookings]);
  const people = contacts ?? [];
  const { due, next } = useMemo(() => followUps(contacts ?? [], today), [contacts, today]);
  const partners = people.filter((c) => c.stage === "partner").length;
  const showMax = !!max && (max.enabled || max.leads.length > 0 || max.handoffs.length > 0);
  const ready = max?.handoffs.filter((h) => h.status === "new") ?? [];
  const fresh = max ? max.leads.filter(yourTurn).length : 0;

  const contact = page?.startsWith("c-") ? (people.find((c) => `c-${c.id}` === page) ?? null) : null;
  const known = page === "new" || !!contact || page === "contacts" || page === "customers" || (page === "leads" && showMax);
  const at = known ? page : null;
  // A link straight to one of these, before its list is in
  const waiting = !known && !!page && ((page.startsWith("c-") && contacts === null && !failed) || (page === "leads" && max === null));
  const { heading, leaving } = usePlace(at);
  const open = (id: string) => {
    leaving();
    setToast("");
    onPage(id);
  };
  const backName = from && PAGE_TITLE[from] ? PAGE_TITLE[from] : "Sales";

  const add = (seed?: ContactInput) => {
    if (seed) drafts.set("new", seed);
    else if (fromCustomer) drafts.delete("new");
    fromCustomer = !!seed;
    open("new");
  };
  const saved = (c: SalesContact, isNew: boolean) => {
    setContacts((all) => [c, ...(all ?? []).filter((x) => x.id !== c.id)]);
    setToast(isNew ? `Added ${c.name}.` : c.next_follow_up && c.stage !== "lost" ? `Saved. ${c.name} comes back up ${shortDay(c.next_follow_up)}.` : `Saved ${c.name}.`);
    onBack();
  };

  const h1 = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-black outline-none">
      {text}
    </h1>
  );
  const addButton = (
    <button type="button" onClick={() => add()} className={barAction}>
      <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> Add contact
    </button>
  );
  const spinner = (
    <div className="flex justify-center py-10 text-slate-500" role="status" aria-label="Loading">
      <Loader2 className="h-5 w-5 animate-spin" />
    </div>
  );
  const problem = (
    <div className="rounded-2xl bg-slate-900 p-4 text-sm">
      <p>We couldn&apos;t load your contacts.</p>
      <button type="button" onClick={load} className="mt-1 min-h-11 font-semibold text-yellow-400">
        Try again
      </button>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl">
      {waiting ? (
        <>
          <AreaBar back="Sales" onBack={onBack} />
          {spinner}
        </>
      ) : at === null ? (
        <>
          <AreaBar back="Home" onBack={onHome}>
            {addButton}
          </AreaBar>
          {h1("Sales")}
          <div className="space-y-6">
            {ready.length > 0 && (
              <section aria-labelledby="ready">
                <h2 id="ready" className="mb-1.5 text-sm font-semibold text-amber-300">
                  Ready to book <span className="tabular-nums">{ready.length}</span>
                </h2>
                <ul className={list}>
                  {ready.slice(0, 3).map((h) => (
                    <li key={h.id} className="flex items-center">
                      <button type="button" onClick={() => open("leads")} className={`${row} min-w-0 flex-1`}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{h.name || "Someone moving"}</span>
                          <span className="block truncate text-sm text-slate-400">{h.readiness === "ready" ? "Ready to book" : "Planning ahead"}</span>
                        </span>
                      </button>
                      {h.phone && <CallIcon phone={h.phone} name={h.name || "them"} />}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="today">
              <h2 id="today" className={groupTitle}>
                Follow up today {due.length > 0 && <span className="tabular-nums">{due.length}</span>}
              </h2>
              {failed ? (
                problem
              ) : contacts === null ? (
                spinner
              ) : due.length ? (
                <ul className={list}>
                  {(allDue || due.length <= 6 ? due : due.slice(0, 5)).map((c) => (
                    <ContactRow key={c.id} c={c} today={today} onOpen={() => open(`c-${c.id}`)} stage={false} />
                  ))}
                  {!allDue && due.length > 6 && (
                    <li>
                      <button type="button" onClick={() => setAllDue(true)} className={moreBtn}>
                        Show all {due.length}
                      </button>
                    </li>
                  )}
                </ul>
              ) : (
                <div className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">
                  {people.length === 0 ? (
                    <>
                      <p className="text-base font-bold text-white">Who sends you moves?</p>
                      <p className="mt-1">Add five realtors and two leasing offices near you. Pick a day to call each one, and they show up here when it comes.</p>
                    </>
                  ) : (
                    <p>
                      You&apos;re caught up.{" "}
                      {next?.next_follow_up ? `Next is ${next.name}, ${shortDay(next.next_follow_up)}.` : "Open a contact and pick a follow-up day, and they show up here when it comes."}
                    </p>
                  )}
                </div>
              )}
            </section>

            <ul className={list} aria-label="Your lists">
              {showMax && (
                <MenuRow icon={Megaphone} title="MAX leads" now={fresh ? `${fresh} for you` : max!.leads.length ? "In progress" : "None yet"} bright={fresh > 0} onOpen={() => open("leads")} />
              )}
              <MenuRow
                icon={Handshake}
                title="Contacts"
                now={contacts === null ? "" : people.length ? `${people.length}${partners ? `, ${plural(partners, "partner")}` : ""}` : "None yet"}
                onOpen={() => open("contacts")}
              />
              <MenuRow icon={Users} title="Customers" now={customers.length ? customers.length.toLocaleString("en-US") : "None yet"} onOpen={() => open("customers")} />
            </ul>
          </div>
        </>
      ) : at === "contacts" ? (
        <>
          <AreaBar back="Sales" onBack={onBack}>
            {addButton}
          </AreaBar>
          {h1("Contacts")}
          {failed ? problem : contacts === null ? spinner : <Contacts people={people} today={today} codes={codes} onOpen={(id) => open(`c-${id}`)} />}
        </>
      ) : at === "customers" ? (
        <>
          <AreaBar back="Sales" onBack={onBack} />
          {h1("Customers")}
          <Customers
            customers={customers}
            today={today}
            contactFor={(c) => people.find((x) => x.email === c.email)}
            onContact={(id) => open(`c-${id}`)}
            onAdd={(c) =>
              add({
                name: c.name,
                email: c.email,
                phone: c.phone,
                kind: "customer",
                stage: "partner",
                notes: `Booked ${c.bookings === 1 ? "once" : `${c.bookings} times`}, move on ${shortDay(c.lastMove)}. Ask who else is moving.`,
              })
            }
          />
        </>
      ) : at === "leads" && max ? (
        <>
          <AreaBar back="Sales" onBack={onBack} />
          {h1("MAX leads")}
          <MaxLeadsPanel data={max} onChange={setMax} />
        </>
      ) : (
        <>
          <AreaBar back={backName} onBack={onBack} />
          <ContactPage
            key={at}
            heading={heading}
            contact={contact}
            draft={drafts.get(at!)}
            onDraft={(d) => (d ? drafts.set(at!, d) : drafts.delete(at!))}
            codes={codes}
            today={today}
            onSaved={(c) => saved(c, at === "new")}
            onDeleted={(id) => {
              setContacts((all) => (all ?? []).filter((x) => x.id !== id));
              setToast("Contact removed.");
              onBack();
            }}
          />
        </>
      )}

      {toast && (
        <p
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-slate-950 shadow-xl"
          role="status"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden /> {toast}
        </p>
      )}
    </div>
  );
}

function MenuRow({ icon: Icon, title, now, bright = false, onOpen }: { icon: LucideIcon; title: string; now: string; bright?: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className={`${row} min-h-14`}>
        <Icon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
        <span className="shrink-0 font-semibold">{title}</span>
        <span className={`min-w-0 flex-1 truncate text-right text-sm ${bright ? "font-semibold text-yellow-400" : "text-slate-400"}`}>{now}</span>
        <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
      </button>
    </li>
  );
}

function CallIcon({ phone, name }: { phone: string; name: string }) {
  return (
    <a href={telHref(phone)} aria-label={`Call ${name}`} className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-yellow-400 hover:bg-slate-800">
      <Phone className="h-5 w-5" />
    </a>
  );
}

function ContactRow({ c, today, onOpen, stage, sent }: { c: SalesContact; today: string; onOpen: () => void; stage: boolean; sent?: number }) {
  const isDue = !!c.next_follow_up && c.next_follow_up <= today && c.stage !== "lost";
  const line = drafts.has(`c-${c.id}`)
    ? "Changes not saved"
    : isDue
      ? c.next_follow_up === today
        ? "Due today"
        : `Due since ${shortDay(c.next_follow_up!)}`
      : c.next_follow_up && c.stage !== "lost"
        ? `Follow up ${shortDay(c.next_follow_up)}`
        : null;
  return (
    <li className="flex items-center">
      <button type="button" onClick={onOpen} className={`${row} min-w-0 flex-1`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{c.name}</span>
          <span className="block truncate text-sm text-slate-400">{who(c)}</span>
          {(line || !!sent || !stage) && (
            <span className="block truncate text-sm">
              {line && <span className={isDue || line.startsWith("Changes") ? "text-amber-300" : "text-slate-400"}>{line}</span>}
              {!stage && c.stage !== "lead" && <span className="text-slate-400">, {CONTACT_STAGE_LABEL[c.stage].toLowerCase()}</span>}
              {!!sent && <span className="text-emerald-300">{line ? ", " : ""}sent you {plural(sent, "booking")}</span>}
            </span>
          )}
        </span>
      </button>
      {c.phone ? (
        <CallIcon phone={c.phone} name={c.name} />
      ) : c.email ? (
        <a href={`mailto:${c.email}`} aria-label={`Email ${c.name}`} className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-yellow-400 hover:bg-slate-800">
          <Mail className="h-5 w-5" />
        </a>
      ) : null}
    </li>
  );
}

function Contacts({ people, today, codes, onOpen }: { people: SalesContact[]; today: string; codes: ToteDiscount[]; onOpen: (id: string) => void }) {
  const [find, setFind] = useState("");
  const [all, setAll] = useState<ContactStage[]>([]);
  const q = find.trim().toLowerCase();
  const hits = q ? people.filter((c) => [c.name, c.company, c.email, c.phone, CONTACT_KIND_LABEL[c.kind]].some((x) => x?.toLowerCase().includes(q))) : people;
  if (!people.length) return <p className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">No contacts yet. Start with realtors and leasing offices: they meet people who are moving every week.</p>;
  return (
    <div className="space-y-5">
      {people.length > 8 && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name, company or type" aria-label="Find a contact" className={search} />}
      {!hits.length && <p className="rounded-2xl bg-slate-900 px-3.5 py-4 text-sm text-slate-400">No contact matches that.</p>}
      {STAGE_ORDER.map((s) => {
        const items = hits.filter((c) => c.stage === s).sort((a, b) => (a.next_follow_up ?? "9999").localeCompare(b.next_follow_up ?? "9999") || a.name.localeCompare(b.name));
        if (!items.length) return null;
        const shown = q || all.includes(s) || items.length <= 11 ? items : items.slice(0, 10);
        return (
          <section key={s} aria-labelledby={`s-${s}`}>
            <h2 id={`s-${s}`} className={groupTitle}>
              {STAGE_GROUP[s]} <span className="tabular-nums">{items.length}</span>
            </h2>
            <ul className={list}>
              {shown.map((c) => (
                <ContactRow key={c.id} c={c} today={today} onOpen={() => onOpen(c.id)} stage sent={c.discount_code ? codes.find((d) => d.code === c.discount_code)?.uses : undefined} />
              ))}
              {shown.length < items.length && (
                <li>
                  <button type="button" onClick={() => setAll((l) => [...l, s])} className={moreBtn}>
                    Show all {items.length}
                  </button>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Customers({
  customers,
  today,
  contactFor,
  onContact,
  onAdd,
}: {
  customers: CustomerSummary[];
  today: string;
  contactFor: (c: CustomerSummary) => SalesContact | undefined;
  onContact: (id: string) => void;
  onAdd: (c: CustomerSummary) => void;
}) {
  const [find, setFind] = useState("");
  const [n, setN] = useState(20);
  const [open, setOpen] = useState<string | null>(null);
  const q = find.trim().toLowerCase();
  const hits = q ? customers.filter((c) => [c.name, c.email, c.phone].some((x) => x?.toLowerCase().includes(q))) : customers;
  if (!customers.length) return <p className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">Customers show up here after their first confirmed booking.</p>;
  return (
    <div className="space-y-4">
      {customers.length > 8 && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name, email or phone" aria-label="Find a customer" className={search} />}
      {!hits.length && <p className="rounded-2xl bg-slate-900 px-3.5 py-4 text-sm text-slate-400">No customer matches that.</p>}
      {hits.length > 0 && (
        <ul className={list}>
          {hits.slice(0, n).map((c) => {
            const on = open === c.email;
            const contact = contactFor(c);
            return (
              <li key={c.email}>
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : c.email)} className={row}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{c.name}</span>
                    <span className="block truncate text-sm text-slate-400">
                      {plural(c.bookings, "move")}, {c.lastMove > today ? "coming up" : "last"} {shortDay(c.lastMove)}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-slate-300">{formatCents(c.spentCents)}</span>
                  <ChevronRight className={`-ml-1.5 h-4 w-4 shrink-0 text-slate-600 transition-transform motion-reduce:transition-none ${on ? "rotate-90" : ""}`} aria-hidden />
                </button>
                {on && (
                  <div className="space-y-2 px-3.5 pb-3.5">
                    <div className="flex gap-2">
                      {c.phone && (
                        <>
                          <a href={telHref(c.phone)} className={reachBtn}>
                            <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> Call
                          </a>
                          <a href={smsHref(c.phone)} className={reachBtn}>
                            <MessageSquare className="h-4 w-4 text-yellow-400" aria-hidden /> Text
                          </a>
                        </>
                      )}
                      <a href={`mailto:${c.email}`} className={reachBtn}>
                        <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> Email
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => (contact ? onContact(contact.id) : onAdd(c))}
                      className="flex min-h-11 items-center gap-2 text-sm font-semibold text-yellow-400"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden /> {contact ? "Open their contact" : "Add to contacts to follow up"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
          {hits.length > n && (
            <li>
              <button type="button" onClick={() => setN((x) => x + 40)} className={moreBtn}>
                Show more
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
