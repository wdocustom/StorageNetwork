"use client";

// Totes: every tote the business owns, each with its own ID and QR label.
// It opens on what matters: anything to check, who has totes and when
// they're due back, and what's on the shelf by kind. One tote has its own
// page. Addresses: ?tab=totes#add, #retired, #out-<booking>, #kind-<name>, #t-<id>

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, Package, Plus, Printer, QrCode, RefreshCw, Trash2, Archive } from "lucide-react";
import { ToteStacks } from "@/components/totes/ToteArt";
import {
  addTotes,
  cancelToteDamageCharge,
  clearToteFlag,
  listAssignableBookings,
  listMyTotes,
  retireTote,
  swapToteCode,
  updateTote,
  type ManagedTote,
  type ToteDamage,
} from "@/app/actions/tote-manager";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { formatCents as usd } from "@/lib/tote-business";
import { formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import { findTotes, outByBooking, shelfByKind } from "@/lib/tote-shelf";
import QrLightbox from "@/components/qr/QrLightbox";
import { AreaBar, MenuRow, Spinner, Toast, barAction, groupTitle, list, localToday, moreBtn, reachBtn, row, search, usePlace, weekDay } from "./area-ui";
import { SaveBar, card, input, label } from "./settings-ui";
import { ReviewFlag, RetireTote } from "./ToteSheets";

const totesOf = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "tote" : "totes"}`;
const kindName = (l: string | null) => l || "No name";
const chargeDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

function damageLine(d: ToteDamage): string {
  const who = d.customer_name ?? "the customer";
  switch (d.status) {
    case "scheduled":
      return `Damaged. ${usd(d.amount_cents)} goes on ${who}'s card ${d.charge_after ? chargeDay(d.charge_after) : "soon"}`;
    case "charged":
      return `Damaged. Charged ${who} ${usd(d.amount_cents)}`;
    case "failed":
      return `Damaged. The charge to ${who} didn't go through`;
    case "cancelled":
      return "Damaged. Charge called off";
    default:
      return "Damaged";
  }
}

type Act = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: React.ReactNode) => Promise<boolean>;

const labelsUrl = (batch?: string) => `/rentals/kit?sheet=totes${batch ? `&added=${encodeURIComponent(batch)}` : ""}`;

export default function TotesPanel({
  bookings,
  stock,
  lid,
  page,
  from,
  onPage,
  onBack,
  onHome,
  onBooking,
  onStock,
}: {
  bookings: ToteBusinessBooking[];
  /** The most they rent out at once, from Settings */
  stock: number | null;
  lid: string;
  page: string | null;
  /** The page this one was opened from */
  from: string | null;
  onPage: (id: string) => void;
  onBack: () => void;
  onHome: () => void;
  onBooking: (id: string) => void;
  onStock: () => void;
}) {
  const [totes, setTotes] = useState<ManagedTote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [appUrl, setAppUrl] = useState("https://storage-network.app");
  const [today, setToday] = useState(localToday);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<React.ReactNode>(null);
  const [problem, setProblem] = useState("");
  const [qr, setQr] = useState<ManagedTote | null>(null);
  const [retiring, setRetiring] = useState<{ tote: ManagedTote; damaged?: boolean } | null>(null);
  const [reviewing, setReviewing] = useState<ManagedTote | null>(null);
  const [retireBusy, setRetireBusy] = useState(false);

  // Just added: offer their labels before anything else
  const [added, setAdded] = useState<{ count: number; batch: string } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    await listMyTotes()
      .then((r) => setTotes(r.totes))
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    if (window.location.origin.includes("localhost")) setAppUrl(window.location.origin);
    setToday(localToday());
    load();
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const all = useMemo(() => totes ?? [], [totes]);
  const out = useMemo(() => outByBooking(all, bookings), [all, bookings]);
  const kinds = useMemo(() => shelfByKind(all), [all]);
  const retired = useMemo(() => all.filter((t) => t.status === "retired"), [all]);
  const flagged = all.filter((t) => t.flag && t.status !== "retired");
  const charging = retired.filter((t) => t.damage?.status === "scheduled");
  const nOut = out.reduce((n, g) => n + g.totes.length, 0);
  const nShelf = kinds.reduce((n, g) => n + g.totes.length, 0);
  const found = useMemo(() => findTotes(all, query), [all, query]);

  const tote = page?.startsWith("t-") ? (all.find((t) => `t-${t.id}` === page) ?? null) : null;
  const group = page?.startsWith("out-") ? out.find((g) => `out-${g.id}` === page) : undefined;
  const kind = page?.startsWith("kind-") ? kinds.find((k) => `kind-${k.label}` === page) : undefined;
  const at = page === "add" || page === "retired" || tote || group || kind ? page : null;
  const { heading, leaving } = usePlace(at);
  const open = (id: string) => {
    setAdded(null);
    leaving();
    setToast(null);
    setProblem("");
    onPage(id);
  };
  const back = () => {
    setProblem("");
    onBack();
  };
  const backName = !from ? "Totes" : from === "retired" ? "Retired" : from.startsWith("out-") ? (out.find((g) => `out-${g.id}` === from)?.customer ?? "Totes") : from.startsWith("kind-") ? kindName(from.slice(5)) : "Totes";

  const act: Act = async (fn, done) => {
    setProblem("");
    const res = await fn().catch(() => ({ ok: false, error: "Something went wrong. Try again." }));
    await load();
    if (!res.ok) setProblem(res.error ?? "Something went wrong. Try again.");
    else if (done) setToast(done);
    return res.ok;
  };

  const h1 = (text: string, mono = false) => (
    <h1 ref={heading} tabIndex={-1} className={`text-2xl font-black outline-none ${mono ? "font-mono tracking-wider" : ""}`}>
      {text}
    </h1>
  );
  const alert = problem && (
    <p className="mb-4 rounded-xl bg-red-950 px-4 py-3 text-sm font-semibold text-red-200" role="alert">
      {problem}
    </p>
  );
  const backBy = (due: string | null) => (due ? (due < today ? `Due back ${weekDay(due)}` : due === today ? "Back today" : `Back ${weekDay(due)}`) : "No pickup date");

  return (
    <div className="mx-auto max-w-2xl">
      {totes === null ? (
        <>
          <AreaBar back="Home" onBack={onHome} />
          <div className="mb-4">{h1("Totes")}</div>
          {failed ? (
            <div className="rounded-2xl bg-slate-900 p-4 text-sm">
              <p>We couldn&apos;t load your totes.</p>
              <button type="button" onClick={load} className="mt-1 min-h-11 font-semibold text-yellow-400">
                Try again
              </button>
            </div>
          ) : (
            <Spinner />
          )}
        </>
      ) : at === null ? (
        <>
          <AreaBar back="Home" onBack={onHome}>
            {all.length > 0 && (
              <button type="button" onClick={() => open("add")} className={barAction}>
                <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> Add totes
              </button>
            )}
          </AreaBar>
          <div className="mb-4">{h1("Totes")}</div>
          {alert}
          {all.length === 0 ? (
            <div className="space-y-6">
              <section className={`${card} text-center`}>
                <ToteStacks lid={lid} className="mx-auto h-24" />
                <p className="mt-3 text-lg font-extrabold">Know where every tote is</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-300">
                  Add the totes you own, then print a QR label for each. Scan them as you load a booking, and this page shows who has them and when they&apos;re due back.
                </p>
                <button type="button" onClick={() => open("add")} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                  <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> Add your totes
                </button>
              </section>
              <ul className={list}>
                <MenuRow icon={Package} title="Booking limit" now={stock ? `${totesOf(stock)} at a time` : "Not set"} onOpen={onStock} />
              </ul>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <div className="flex gap-6">
                  <p>
                    <b className="text-3xl font-black tabular-nums">{nShelf.toLocaleString("en-US")}</b> <span className="text-slate-300">on the shelf</span>
                  </p>
                  <p>
                    <b className="text-3xl font-black tabular-nums">{nOut.toLocaleString("en-US")}</b> <span className="text-slate-300">out</span>
                  </p>
                </div>
                <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-800" aria-hidden>
                  <span className="bg-yellow-400" style={{ width: `${(nShelf / Math.max(1, nShelf + nOut)) * 100}%` }} />
                  <span className="flex-1 bg-sky-400" />
                </div>
              </div>

              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find by ID, kind or customer" aria-label="Find a tote" className={search} />

              {query.trim() ? (
                found.length ? (
                  <Rows totes={found} onOpen={(t) => open(`t-${t.id}`)} />
                ) : (
                  <p className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">No totes match &ldquo;{query.trim()}&rdquo;.</p>
                )
              ) : (
                <>
                  {flagged.length > 0 && (
                    <section aria-labelledby="check">
                      <h2 id="check" className="mb-1.5 text-sm font-semibold text-amber-300">
                        May be damaged <span className="tabular-nums">{flagged.length}</span>
                      </h2>
                      <ul className={list}>
                        {flagged.map((t) => (
                          <li key={t.id}>
                            <button type="button" onClick={() => setReviewing(t)} className={row}>
                              <span className="min-w-0 flex-1">
                                <span className="block font-mono font-bold tracking-wider">{formatToteCode(t.code)}</span>
                                <span className="block truncate text-sm text-slate-400">{t.flag!.note ?? "Compare the photos"}</span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold text-amber-300">Review</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {charging.length > 0 && (
                    <section aria-labelledby="charges">
                      <h2 id="charges" className={groupTitle}>
                        Damage charges coming up <span className="tabular-nums">{charging.length}</span>
                      </h2>
                      <Rows totes={charging} onOpen={(t) => open(`t-${t.id}`)} />
                    </section>
                  )}
                  {out.length > 0 && (
                    <section aria-labelledby="out">
                      <h2 id="out" className={groupTitle}>
                        Out now
                      </h2>
                      <ul className={list}>
                        {out.map((g) => (
                          <li key={g.id}>
                            <button type="button" onClick={() => open(`out-${g.id}`)} className={`${row} min-h-14`}>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-bold">{g.customer ?? "Not on a booking"}</span>
                                <span className="block text-sm text-slate-400">{totesOf(g.totes.length)}</span>
                              </span>
                              {g.id && <span className={`shrink-0 text-sm ${g.due && g.due < today ? "font-semibold text-amber-300" : "text-slate-300"}`}>{backBy(g.due)}</span>}
                              <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {kinds.length > 0 && (
                    <section aria-labelledby="shelf">
                      <h2 id="shelf" className={groupTitle}>
                        On the shelf
                      </h2>
                      <ul className={list}>
                        {kinds.map((k) => (
                          <li key={k.label}>
                            <button type="button" onClick={() => open(`kind-${k.label}`)} className={`${row} min-h-14`}>
                              <span className="min-w-0 flex-1 truncate font-bold">{kindName(k.label)}</span>
                              <span className="shrink-0 text-sm tabular-nums text-slate-300">{totesOf(k.totes.length)}</span>
                              <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  <ul className={list} aria-label="More">
                    <li>
                      <Link href={labelsUrl()} className={`${row} min-h-14`}>
                        <Printer className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                        <span className="flex-1 font-semibold">Print labels</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                      </Link>
                    </li>
                    <MenuRow icon={Package} title="Booking limit" now={stock ? `${totesOf(stock)} at a time` : "Not set"} onOpen={onStock} />
                    {retired.length > 0 && <MenuRow icon={Archive} title="Retired" now={retired.length.toLocaleString("en-US")} onOpen={() => open("retired")} />}
                  </ul>
                </>
              )}
            </div>
          )}
        </>
      ) : at === "add" ? (
        <>
          <AreaBar back="Totes" onBack={back} />
          {added ? (
            <>
              <div className="mb-4">{h1(`Added ${totesOf(added.count)}`)}</div>
              <div className={`${card} space-y-3`} role="status">
                <p className="text-slate-300">Print {added.count === 1 ? "its QR label" : "their QR labels"} now, and stick {added.count === 1 ? "it" : "one"} on {added.count === 1 ? "the tote" : "each tote"}. Only the {added.count === 1 ? "one" : added.count} you just added will print.</p>
                <Link href={labelsUrl(added.batch)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                  <Printer className="h-4 w-4" aria-hidden /> Print {added.count === 1 ? "1 new label" : `${added.count} new labels`}
                </Link>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAdded(null)} className={reachBtn}>
                    Add more
                  </button>
                  <button type="button" onClick={back} className={reachBtn}>
                    Done
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mb-4">{h1("Add totes")}</div>
              {alert}
              <AddTotes
                // Until they've added any, start at the number they said they rent out
                start={all.length ? 10 : Math.min(stock ?? 10, 200)}
                names={[...new Set(all.map((t) => t.label).filter((l): l is string => !!l))].slice(0, 6)}
                onAdd={async (count, name) => {
                  let batch = "";
                  const ok = await act(async () => {
                    const res = await addTotes({ count, label: name });
                    if (res.ok) batch = res.batch;
                    return res;
                  });
                  if (ok) setAdded({ count, batch });
                }}
              />
            </>
          )}
        </>
      ) : tote ? (
        <>
          <AreaBar back={backName} onBack={back} />
          <div className="mb-4">
            {h1(formatToteCode(tote.code), true)}
            <p className="mt-1 text-slate-300">
              {tote.status === "retired"
                ? `Retired. ${tote.damage ? `${damageLine(tote.damage)}.` : "Its ID is never used again."}`
                : tote.status === "out"
                  ? tote.booking_customer
                    ? `With ${tote.booking_customer}`
                    : "Out, not on a booking"
                  : "On the shelf"}
            </p>
          </div>
          {alert}
          <TotePage
            key={tote.id}
            tote={tote}
            bookings={bookings}
            act={act}
            onQr={() => setQr(tote)}
            onReview={() => setReviewing(tote)}
            onRetire={() => setRetiring({ tote })}
            onSaved={back}
          />
        </>
      ) : group ? (
        <>
          <AreaBar back="Totes" onBack={back} />
          <div className="mb-4">
            {h1(group.customer ?? "Not on a booking")}
            <p className="mt-1 text-slate-300">
              {totesOf(group.totes.length)}
              {group.id && <span className={group.due && group.due < today ? "text-amber-300" : ""}>, {backBy(group.due).replace(/^./, (c) => c.toLowerCase())}</span>}
            </p>
          </div>
          {bookings.some((b) => b.id === group.id) && (
            <button type="button" onClick={() => onBooking(group.id)} className="mb-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-800 text-sm font-bold hover:bg-slate-700">
              Open the booking
            </button>
          )}
          <CodeGrid totes={group.totes} onOpen={(t) => open(`t-${t.id}`)} />
        </>
      ) : kind ? (
        <>
          <AreaBar back="Totes" onBack={back} />
          <div className="mb-4">
            {h1(kindName(kind.label))}
            <p className="mt-1 text-slate-300">{totesOf(kind.totes.length)} on the shelf</p>
          </div>
          <CodeGrid totes={kind.totes} onOpen={(t) => open(`t-${t.id}`)} />
        </>
      ) : (
        <>
          <AreaBar back="Totes" onBack={back} />
          <div className="mb-4">{h1("Retired")}</div>
          <Rows totes={retired} onOpen={(t) => open(`t-${t.id}`)} />
        </>
      )}

      {qr && (
        <QrLightbox value={toteQrUrl(qr.code, appUrl)} title={qr.label ?? "Tote"} caption={formatToteCode(qr.code)} filename={`tote-${qr.code}`} onClose={() => setQr(null)}>
          <p className="mt-2 text-center text-xs text-slate-500">Print it on the tote. Scan it to load this tote onto an order.</p>
        </QrLightbox>
      )}
      {retiring && (
        <RetireTote
          tote={retiring.tote}
          startDamaged={retiring.damaged}
          busy={retireBusy}
          onClose={() => setRetiring(null)}
          onRetire={async (damaged, charge, photoIds, done) => {
            setRetireBusy(true);
            const ok = await act(() => retireTote(retiring.tote.id, { damaged, charge, photoIds }), done);
            setRetireBusy(false);
            setRetiring(null);
            if (ok && tote) back();
          }}
        />
      )}
      {reviewing && (
        <ReviewFlag
          tote={reviewing}
          onClose={() => setReviewing(null)}
          onFine={(photoId) => act(() => clearToteFlag(photoId), "Marked as fine.").then(() => setReviewing(null))}
          onDamaged={() => {
            setRetiring({ tote: reviewing, damaged: true });
            setReviewing(null);
          }}
        />
      )}
      <Toast>{toast}</Toast>
    </div>
  );
}

/** Totes in different places: the ID, and where it is */
function Rows({ totes, onOpen }: { totes: ManagedTote[]; onOpen: (t: ManagedTote) => void }) {
  const [many, setMany] = useState(20);
  return (
    <ul className={list}>
      {totes.slice(0, many).map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => onOpen(t)} className={`${row} min-h-14`}>
            <span className="min-w-0 flex-1">
              <span className="block font-mono font-bold tracking-wider">{formatToteCode(t.code)}</span>
              <span className="block text-sm text-slate-400">
                {t.status === "retired" ? (t.damage ? damageLine(t.damage) : "Retired") : [t.label, t.status === "out" ? (t.booking_customer ? `with ${t.booking_customer}` : "out") : "on the shelf"].filter(Boolean).join(", ")}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
          </button>
        </li>
      ))}
      {totes.length > many && (
        <li>
          <button type="button" onClick={() => setMany((n) => n + 50)} className={moreBtn}>
            Show more ({(totes.length - many).toLocaleString("en-US")} left)
          </button>
        </li>
      )}
    </ul>
  );
}

/** Totes that only differ by ID: just the IDs, a few to a line */
function CodeGrid({ totes, onOpen }: { totes: ManagedTote[]; onOpen: (t: ManagedTote) => void }) {
  const [many, setMany] = useState(45);
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {totes.slice(0, many).map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onOpen(t)}
              className={`flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 font-mono text-sm font-bold tracking-wide hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400 ${t.flag ? "text-amber-300 ring-1 ring-amber-300/50" : ""}`}
            >
              {formatToteCode(t.code)}
              {t.flag && <span className="sr-only">, may be damaged</span>}
            </button>
          </li>
        ))}
      </ul>
      {totes.length > many && (
        <button type="button" onClick={() => setMany((n) => n + 90)} className={`${moreBtn} mt-2 rounded-xl`}>
          Show more ({(totes.length - many).toLocaleString("en-US")} left)
        </button>
      )}
    </>
  );
}

function AddTotes({ start, names, onAdd }: { start: number; names: string[]; onAdd: (count: number, name: string) => Promise<void> }) {
  const [count, setCount] = useState(String(start));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(count);
  return (
    <form
      className={`${card} space-y-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onAdd(n, name);
        setBusy(false);
      }}
    >
      <label className="block">
        <span className={label}>How many</span>
        <input className={`${input} max-w-[8rem]`} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
        {n > 200 && <span className="mt-1 block text-sm text-amber-300">Add up to 200 at a time.</span>}
      </label>
      <div>
        <label className="block">
          <span className={label}>What kind (optional)</span>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Large 27-gal" maxLength={40} />
        </label>
        {names.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {names.map((x) => (
              <button key={x} type="button" onClick={() => setName(x)} aria-pressed={name === x} className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${name === x ? "bg-yellow-400 text-slate-950" : "bg-slate-800 hover:bg-slate-700"}`}>
                {x}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="text-sm text-slate-400">Each tote gets its own ID and QR code. Print the labels next: 10 to a page on Avery 5163 sheets.</p>
      <button type="submit" disabled={busy || !(n >= 1 && n <= 200)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Add {n ? totesOf(n) : "totes"}
      </button>
    </form>
  );
}

function TotePage({
  tote,
  bookings,
  act,
  onQr,
  onReview,
  onRetire,
  onSaved,
}: {
  tote: ManagedTote;
  bookings: ToteBusinessBooking[];
  act: Act;
  onQr: () => void;
  onReview: () => void;
  onRetire: () => void;
  onSaved: () => void;
}) {
  const start = { label: tote.label ?? "", notes: tote.notes ?? "", status: tote.status === "out" ? "out" : "available", bookingId: tote.booking_id ?? "" };
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState("");
  const [choices, setChoices] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    listAssignableBookings()
      .then(setChoices)
      .catch(() => {});
  }, []);
  const dirty = JSON.stringify(f) !== JSON.stringify(start);
  const run = async (key: string, fn: Parameters<Act>[0], done: string) => {
    setBusy(key);
    const ok = await act(fn, done);
    setBusy("");
    return ok;
  };

  const big = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700 disabled:opacity-60";
  if (tote.status === "retired")
    return tote.damage?.status === "scheduled" ? (
      <button
        type="button"
        disabled={!!busy}
        className={big}
        onClick={() => {
          if (window.confirm(`Call off the ${usd(tote.damage!.amount_cents)} charge to ${tote.damage!.customer_name ?? "the customer"}?`)) run("charge", () => cancelToteDamageCharge(tote.damage!.id), "Charge called off.");
        }}
      >
        {busy === "charge" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Call off the charge
      </button>
    ) : null;

  // The booking it's on stays a choice, even once that booking has closed
  const options = tote.booking_id && !choices.some((c) => c.id === tote.booking_id) ? [{ id: tote.booking_id, label: tote.booking_customer ?? "Current booking" }, ...choices] : choices;
  const nice = (id: string, l: string) => {
    const b = bookings.find((x) => x.id === id);
    return b ? `${b.customer_name}, ${b.delivery_date ? weekDay(b.delivery_date) : "dates to come"}` : l;
  };
  return (
    <div className="space-y-4">
      {tote.flag && (
        <button type="button" onClick={onReview} className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-amber-400/15 px-4 py-3 text-left text-sm text-amber-200 hover:bg-amber-400/25">
          <span className="flex-1">
            <b className="block">May be damaged</b>
            {tote.flag.note ?? "Compare the photos from when it went out and came back."}
          </span>
          <b>Review</b>
        </button>
      )}
      <form
        className={`${card} space-y-4`}
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(
            "save",
            () => updateTote({ id: tote.id, label: f.label, notes: f.notes, status: f.status as "available" | "out", bookingId: f.status === "out" ? f.bookingId || null : null }),
            `Saved ${formatToteCode(tote.code)}.`,
          );
          if (ok) onSaved();
        }}
      >
        <fieldset>
          <legend className={label}>Where is it?</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1">
            {(
              [
                ["available", "On the shelf"],
                ["out", "Out"],
              ] as const
            ).map(([v, text]) => (
              <button
                key={v}
                type="button"
                aria-pressed={f.status === v}
                onClick={() => setF((x) => ({ ...x, status: v, bookingId: v === "available" ? "" : x.bookingId || (tote.booking_id ?? "") }))}
                className={`min-h-11 rounded-lg text-sm font-bold ${f.status === v ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
              >
                {text}
              </button>
            ))}
          </div>
        </fieldset>
        {f.status === "out" && (
          <label className="block">
            <span className={label}>Who has it?</span>
            <select value={f.bookingId} onChange={(e) => setF((x) => ({ ...x, bookingId: e.target.value }))} className={input}>
              <option value="">Not on a booking</option>
              {options.map((b) => (
                <option key={b.id} value={b.id}>
                  {nice(b.id, b.label)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className={label}>Kind</span>
          <input className={input} value={f.label} onChange={(e) => setF((x) => ({ ...x, label: e.target.value }))} placeholder="Large 27-gal" maxLength={40} />
        </label>
        <label className="block">
          <span className={label}>Notes, just for you</span>
          <textarea className={input} rows={2} value={f.notes} onChange={(e) => setF((x) => ({ ...x, notes: e.target.value }))} placeholder="Cracked lid" maxLength={300} />
        </label>
        <SaveBar busy={busy === "save"} dirty={dirty} note={null} />
      </form>
      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" onClick={onQr} className={big}>
          <QrCode className="h-4 w-4" aria-hidden /> Show QR label
        </button>
        <button
          type="button"
          disabled={!!busy}
          className={big}
          onClick={() => {
            if (window.confirm(`Give ${formatToteCode(tote.code)} a new ID and QR code? The old label stops working for good: print and stick on the new one.`)) run("swap", () => swapToteCode(tote.id), "New ID ready. Print its label.");
          }}
        >
          {busy === "swap" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Replace a lost label
        </button>
        <button type="button" disabled={!!busy} onClick={onRetire} className={`${big} text-slate-300 hover:text-red-300`}>
          <Trash2 className="h-4 w-4" aria-hidden /> Retire this tote
        </button>
      </div>
    </div>
  );
}
