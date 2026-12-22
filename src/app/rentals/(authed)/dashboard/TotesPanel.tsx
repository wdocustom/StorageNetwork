"use client";

// Totes tab: the tote manager, included free with every plan: every tote
// the business owns, each with a platform-unique code and its own QR label.
// (The sample-totes preview below is from when it was a paid add-on.)

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Camera, Check, Loader2, Pencil, Plus, Printer, QrCode, RefreshCw, ScanLine, Search, Trash2, X, Heart } from "lucide-react";
import QRCode from "react-qr-code";
import { ToteIcon } from "@/components/totes/ToteArt";
import {
  addTotes,
  listAssignableBookings,
  cancelToteDamageCharge,
  clearToteFlag,
  getToteFlag,
  listMyTotes,
  retireCheck,
  retireTote,
  uploadDamagePhoto,
  startTotesAddon,
  swapToteCode,
  updateTote,
  type ManagedTote,
  type ToteDamage,
} from "@/app/actions/tote-manager";
import type { DamageCandidate } from "@/lib/server/tote-damage";
import type { TotePhoto } from "@/lib/server/tote-photos";
import { INTRO_OFFER, TOTES_ADDON_PRICE_CENTS, formatCents, introCents } from "@/lib/tote-business";
import { formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import QrLightbox from "@/components/qr/QrLightbox";

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

const STATUS_STYLE: Record<ManagedTote["status"], string> = {
  available: "bg-emerald-400/15 text-emerald-300",
  out: "bg-sky-400/15 text-sky-300",
  retired: "bg-slate-700/60 text-slate-400",
};
const STATUS_LABEL: Record<ManagedTote["status"], string> = { available: "on the shelf", out: "out", retired: "retired" };

// Sneak-peek sample (no real codes)
const SAMPLE: ManagedTote[] = [
  { id: "s1", code: "K7PQ2D9", label: "Large 27-gal", notes: null, status: "out", booking_id: "b", booking_customer: "Pat Doe", in_move: true, created_at: "" },
  { id: "s2", code: "3XMV8RA", label: "Large 27-gal", notes: null, status: "available", booking_id: null, booking_customer: null, in_move: false, created_at: "" },
  { id: "s3", code: "W1NC4HT", label: "Wardrobe", notes: null, status: "out", booking_id: "b", booking_customer: "Sam Lee", in_move: false, created_at: "" },
];

export default function TotesPanel({ slug, name, lid, intro = false }: { slug: string; name: string; lid: string; intro?: boolean }) {
  const [data, setData] = useState<{ addonActive: boolean; totes: ManagedTote[] } | null>(null);
  const [appUrl, setAppUrl] = useState("https://storage-network.app");
  const reload = () =>
    listMyTotes()
      .then(setData)
      .catch(() => setData({ addonActive: false, totes: [] }));
  useEffect(() => {
    setAppUrl(window.location.origin.includes("localhost") ? window.location.origin : "https://storage-network.app");
    reload();
  }, []);

  if (!data) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />;
  return data.addonActive ? <Manager totes={data.totes} reload={reload} appUrl={appUrl} slug={slug} /> : <SneakPeek name={name} lid={lid} intro={intro} />;
}

// ── Sneak peek + enable ──────────────────────────────────────────────────

function SneakPeek({ name, lid, intro }: { name: string; lid: string; intro: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const enable = async () => {
    setBusy(true);
    setError("");
    const res = await startTotesAddon().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    window.location.href = res.url;
  };
  const cta = (
    <button
      type="button"
      onClick={enable}
      disabled={busy}
      className="flex items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 py-3 text-sm font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add the tote manager,{" "}
      {intro ? (
        <>
          <s className="font-bold opacity-60">{formatCents(TOTES_ADDON_PRICE_CENTS)}</s> {formatCents(introCents(TOTES_ADDON_PRICE_CENTS))}/month for {INTRO_OFFER.months} months
        </>
      ) : (
        <>{formatCents(TOTES_ADDON_PRICE_CENTS)}/month</>
      )}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* The pitch, next to what it looks like when loading up */}
      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[1fr_300px] md:items-center">
          <div>
            <h2 className="text-2xl font-extrabold leading-tight sm:text-[28px]">Know where every tote is, and who has it.</h2>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-slate-300">
              Each tote gets its own QR label. Scan them as you load an order, and your dashboard always shows what&apos;s on the shelf and what&apos;s out with whom.
            </p>
            <div className="mt-5 flex flex-col items-start gap-2">
              {cta}
              {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
              <p className="text-xs text-slate-400">Labels print on standard Avery 5163 sheets, 10 to a page.</p>
            </div>
          </div>
          <LoadingPreview name={name} lid={lid} />
        </div>
      </section>

      {/* What it does, for you and for your customers */}
      <section className="grid gap-3 md:grid-cols-3">
        <Benefit icon={<QrCode className="h-5 w-5" />} title="Every tote, accounted for">
          On the shelf, out on an order, or retired. Find any tote by its ID or the customer who has it.
        </Benefit>
        <Benefit icon={<ScanLine className="h-5 w-5" />} title="Load orders without miscounting">
          Scan each tote with your phone as it's loaded up. The order counts up until it&apos;s complete. Mark the pickup done and they&apos;re back on the shelf.
        </Benefit>
        <Benefit icon={<Heart className="h-5 w-5" />} title="A perk your customers remember">
          Customers scan a tote, snap a photo, and AI lists what&apos;s inside. Later they search their whole move to find the coffee maker. Your name is on every page.
        </Benefit>
      </section>

      {/* The customer side, in one glance */}
      <section className={`${card} grid gap-4 sm:grid-cols-[1fr_260px] sm:items-center`}>
        <div>
          <h3 className="text-lg font-extrabold">Your customers unpack faster</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">
            Every tote they rent from you becomes a searchable list. Contents stay private: scanning a tote from anyone else&apos;s phone shows nothing inside.
          </p>
        </div>
        <div className="rounded-xl bg-white p-3 text-slate-900" aria-hidden>
          <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-500">
            <Search className="h-4 w-4" /> coffee maker
          </div>
          <div className="mt-2 flex items-center gap-3 rounded-lg px-1 py-1.5">
            <ToteIcon lid={lid} className="h-7 w-9 shrink-0" />
            <div className="min-w-0">
              <p className="font-mono text-sm font-black tracking-wider">K7PQ-2D9</p>
              <p className="truncate text-xs text-slate-500">Kitchen: coffee maker, mugs, kettle</p>
            </div>
          </div>
        </div>
      </section>

      <div>
        <p className="mb-2 text-sm font-semibold text-slate-400">Your Totes tab with the tote manager on (sample totes)</p>
        <ul className="pointer-events-none space-y-2 opacity-70" aria-hidden>
          {SAMPLE.map((t) => (
            <ToteRow key={t.id} tote={t} />
          ))}
        </ul>
      </div>

      <section className={card}>
        <h3 className="font-extrabold">Questions</h3>
        <dl className="mt-2 divide-y divide-slate-800 text-sm">
          {[
            ["What do I need to start?", "Your phone and a sheet of Avery 5163 or 8163 labels. Add your totes, print their labels, and stick one on each."],
            ["What if a label gets torn off?", "Give that tote a new code and print a fresh label. The old one stops working for good, and codes are never reused."],
            ["Can I stop any time?", "Yes. Your totes and their codes stay saved if you turn it back on later."],
          ].map(([q, a]) => (
            <div key={q} className="py-3">
              <dt className="font-bold text-white">{q}</dt>
              <dd className="mt-1 text-slate-300">{a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col items-start gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/5 p-5 sm:flex-row sm:items-center">
        <p className="flex-1 text-[15px] font-semibold text-slate-200">If it keeps one tote from going missing each month, it pays for itself.</p>
        {cta}
      </section>
    </div>
  );
}

function Benefit({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className={card}>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-yellow-400/10 text-yellow-400">{icon}</span>
      <h3 className="mt-3 font-extrabold">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-slate-300">{children}</p>
    </div>
  );
}

/** A tote label and an order being loaded: 14 of 20 totes scanned. */
function LoadingPreview({ name, lid }: { name: string; lid: string }) {
  const total = 20;
  const scanned = 14;
  return (
    <div className="relative mx-auto w-full max-w-[300px] pb-12" aria-hidden>
      <div className="rounded-xl border border-slate-700 bg-slate-950 p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-bold text-white">Loading Pat&apos;s order</p>
          <p className="text-sm font-black tabular-nums text-yellow-400">
            {scanned}/{total}
          </p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-yellow-400" style={{ width: `${(scanned / total) * 100}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-5 gap-x-2 gap-y-1.5">
          {Array.from({ length: total }, (_, i) => (
            <ToteIcon key={i} lid={i < scanned ? lid : "#334155"} className={`w-full ${i < scanned ? "" : "opacity-40"}`} />
          ))}
        </div>
      </div>
      {/* The label on a tote */}
      <div className="absolute bottom-0 -right-2 flex w-[180px] rotate-[-3deg] items-center gap-2 rounded-lg bg-white p-2 text-slate-900 shadow-xl ring-1 ring-black/10 sm:-right-4">
        <QRCode value="https://storage-network.app/q/K7PQ2D9" size={64} level="M" className="h-14 w-14 shrink-0" />
        <div className="min-w-0">
          <p className="truncate text-[10px] font-bold text-slate-500">{name}</p>
          <p className="font-mono text-sm font-black tracking-wider">K7PQ-2D9</p>
          <p className="text-[9px] leading-tight text-slate-500">Scan to track what&apos;s inside</p>
        </div>
      </div>
    </div>
  );
}

// ── The manager ──────────────────────────────────────────────────────────

function ToteRow({ tote, actions }: { tote: ManagedTote; actions?: React.ReactNode }) {
  return (
    <li className={`${card} flex flex-wrap items-center gap-3`}>
      <span className="font-mono text-lg font-black tracking-wider">{formatToteCode(tote.code)}</span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[tote.status]}`}>{STATUS_LABEL[tote.status]}</span>
      {tote.flag && tote.status !== "retired" && (
        <span className="flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300">
          <AlertTriangle className="h-3 w-3" /> may be damaged
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-sm text-slate-400">
        {[tote.label, tote.booking_customer ? `with ${tote.booking_customer}` : null, tote.damage ? damageLine(tote.damage) : null].filter(Boolean).join(" · ")}
      </span>
      {actions}
    </li>
  );
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const usd = (c: number) => formatCents(c);

function damageLine(d: ToteDamage): string {
  const who = d.customer_name ?? "the customer";
  switch (d.status) {
    case "scheduled":
      return `damaged · ${usd(d.amount_cents)} to ${who}'s card ${d.charge_after ? `on ${shortDay(d.charge_after)}` : "soon"}`;
    case "charged":
      return `damaged · charged ${who} ${usd(d.amount_cents)}`;
    case "failed":
      return `damaged · charge to ${who} didn't go through`;
    case "cancelled":
      return "damaged · charge called off";
    default:
      return "damaged";
  }
}

function Manager({ totes, reload, appUrl, slug }: { totes: ManagedTote[]; reload: () => void; appUrl: string; slug: string }) {
  const [count, setCount] = useState("10");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ManagedTote["status"]>("all");
  const [qr, setQr] = useState<ManagedTote | null>(null);
  const [editing, setEditing] = useState<ManagedTote | null>(null);
  const [retiring, setRetiring] = useState<{ tote: ManagedTote; damaged?: boolean } | null>(null);
  const [reviewing, setReviewing] = useState<ManagedTote | null>(null);

  const counts = useMemo(
    () => ({
      available: totes.filter((t) => t.status === "available").length,
      out: totes.filter((t) => t.status === "out").length,
      retired: totes.filter((t) => t.status === "retired").length,
    }),
    [totes],
  );
  const q = query.trim().toUpperCase().replace(/[\s-]/g, "");
  const shown = totes.filter(
    (t) =>
      (filter === "all" ? t.status !== "retired" : t.status === filter) &&
      (!q || t.code.includes(q) || (t.label ?? "").toUpperCase().includes(q) || (t.booking_customer ?? "").toUpperCase().includes(q)),
  );

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) => {
    setBusy(key);
    setMsg(null);
    const res = await fn().catch(() => ({ ok: false, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setMsg({ ok: false, text: res.error ?? "Something went wrong." });
    else {
      if (done) setMsg({ ok: true, text: done });
      reload();
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ["On the shelf", counts.available],
            ["Out", counts.out],
            ["Retired", counts.retired],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className={card}>
            <p className="text-2xl font-black tabular-nums">{v}</p>
            <p className="text-xs text-slate-400">{k}</p>
          </div>
        ))}
      </div>

      <section className={card}>
        <h2 className="text-sm font-bold text-white">Add totes</h2>
        <p className="mt-1 text-sm text-slate-400">Each new tote gets its own ID and QR code, unique across the whole network.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input className={`${input} w-20`} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} aria-label="How many totes" />
          <input className={`${input} min-w-0 flex-1`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (optional), e.g. Large 27-gal" aria-label="Tote name" maxLength={40} />
          <button
            type="button"
            disabled={busy === "add" || !Number(count)}
            onClick={() => run("add", () => addTotes({ count: Number(count), label }), `Added ${count} totes.`)}
            className="flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3">
          <Search className="h-4 w-4 shrink-0 text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find by ID, name or customer" aria-label="Find a tote" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white outline-none" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Show" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">
          <option value="all">All in use</option>
          <option value="available">On the shelf</option>
          <option value="out">Out</option>
          <option value="retired">Retired</option>
        </select>
        <Link href="/rentals/kit?sheet=totes" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2.5 text-sm font-semibold hover:bg-slate-700">
          <Printer className="h-4 w-4" /> Print labels
        </Link>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}

      {totes.length === 0 ? (
        <div className={`${card} text-center text-sm text-slate-400`}>No totes yet. Add the ones you own above to give each its QR code.</div>
      ) : shown.length === 0 ? (
        <div className={`${card} text-center text-sm text-slate-400`}>No totes match.</div>
      ) : (
        <ul className="space-y-2">
          {shown.slice(0, 300).map((t) => (
            <ToteRow
              key={t.id}
              tote={t}
              actions={
                <div className="flex gap-1">
                  <IconBtn label="QR code" onClick={() => setQr(t)}>
                    <QrCode className="h-4 w-4" />
                  </IconBtn>
                  {t.flag && t.status !== "retired" && (
                    <button
                      type="button"
                      onClick={() => setReviewing(t)}
                      className="rounded-lg bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/25"
                    >
                      Review
                    </button>
                  )}
                  {t.status !== "retired" && (
                    <IconBtn label="Edit" onClick={() => setEditing(t)}>
                      <Pencil className="h-4 w-4" />
                    </IconBtn>
                  )}
                  {t.damage?.status === "scheduled" && (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        if (!window.confirm(`Call off the ${usd(t.damage!.amount_cents)} charge to ${t.damage!.customer_name ?? "the customer"}?`)) return;
                        run("cancel-damage", () => cancelToteDamageCharge(t.damage!.id), "Charge called off.");
                      }}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-60"
                    >
                      Don&apos;t charge
                    </button>
                  )}
                </div>
              }
            />
          ))}
          {shown.length > 300 && <li className="text-center text-sm text-slate-500">Showing 300 of {shown.length}. Search to narrow it down.</li>}
        </ul>
      )}

      {qr && (
        <QrLightbox value={toteQrUrl(qr.code, appUrl)} title={qr.label ?? "Tote"} caption={formatToteCode(qr.code)} filename={`tote-${qr.code}`} onClose={() => setQr(null)}>
          <p className="mt-2 text-center text-xs text-slate-500">Print it on the tote. Scan it to load this tote onto an order.</p>
        </QrLightbox>
      )}
      {editing && (
        <EditTote
          tote={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(patch) => run("save", () => updateTote({ id: editing.id, ...patch }), "Saved.").then(() => setEditing(null))}
          onSwap={() => {
            if (!window.confirm(`Give ${formatToteCode(editing.code)} a new ID and QR code? The old label stops working for good: print and stick on the new one.`)) return;
            run("swap", () => swapToteCode(editing.id), "New code issued. Print its label.").then(() => setEditing(null));
          }}
          onRetire={() => {
            setRetiring({ tote: editing });
            setEditing(null);
          }}
        />
      )}
      {retiring && (
        <RetireTote
          tote={retiring.tote}
          startDamaged={retiring.damaged}
          busy={busy === "retire"}
          onClose={() => setRetiring(null)}
          onRetire={(damaged, charge, photoIds, done) => run("retire", () => retireTote(retiring.tote.id, { damaged, charge, photoIds }), done).then(() => setRetiring(null))}
        />
      )}
      {reviewing && (
        <ReviewFlag
          tote={reviewing}
          onClose={() => setReviewing(null)}
          onFine={(photoId) => run("clear", () => clearToteFlag(photoId), "Marked as fine.").then(() => setReviewing(null))}
          onDamaged={() => {
            setRetiring({ tote: reviewing, damaged: true });
            setReviewing(null);
          }}
        />
      )}
      <p className="text-xs text-slate-500">Booking site: {slug}.storage-network.app</p>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white">
      {children}
    </button>
  );
}

function EditTote({
  tote,
  busy,
  onClose,
  onSave,
  onSwap,
  onRetire,
}: {
  tote: ManagedTote;
  busy: string | null;
  onClose: () => void;
  onSave: (patch: { label: string; notes: string; status: "available" | "out"; bookingId: string | null }) => void;
  onSwap: () => void;
  onRetire: () => void;
}) {
  const [f, setF] = useState({ label: tote.label ?? "", notes: tote.notes ?? "", status: tote.status === "out" ? "out" : "available", bookingId: tote.booking_id ?? "" });
  const [bookings, setBookings] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    listAssignableBookings().then(setBookings).catch(() => {});
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Edit tote" onClick={onClose}>
      <div className="w-full max-w-md space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xl font-black tracking-wider">{formatToteCode(tote.code)}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <input className={input} value={f.label} onChange={(e) => setF((x) => ({ ...x, label: e.target.value }))} placeholder="Name, e.g. Large 27-gal" aria-label="Name" maxLength={40} />
        <textarea className={input} rows={2} value={f.notes} onChange={(e) => setF((x) => ({ ...x, notes: e.target.value }))} placeholder="Notes (cracked lid, etc.)" aria-label="Notes" maxLength={300} />
        <label className="block text-sm text-slate-300">
          Where is it?
          <select value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value as "available" | "out", bookingId: e.target.value === "available" ? "" : x.bookingId }))} className={`${input} mt-1`}>
            <option value="available">On the shelf</option>
            <option value="out">Out with a customer</option>
          </select>
        </label>
        {f.status === "out" && (
          <label className="block text-sm text-slate-300">
            Booking
            <select value={f.bookingId} onChange={(e) => setF((x) => ({ ...x, bookingId: e.target.value }))} className={`${input} mt-1`}>
              <option value="">Not linked to a booking</option>
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          disabled={!!busy}
          onClick={() => onSave({ label: f.label, notes: f.notes, status: f.status as "available" | "out", bookingId: f.status === "out" ? f.bookingId || null : null })}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
        >
          {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
        <div className="flex gap-2 border-t border-slate-800 pt-3">
          <button type="button" disabled={!!busy} onClick={onSwap} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60">
            <RefreshCw className="h-4 w-4" /> Swap code
          </button>
          <button type="button" disabled={!!busy} onClick={onRetire} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-2 text-sm font-semibold text-slate-300 hover:text-red-300 disabled:opacity-60">
            <Trash2 className="h-4 w-4" /> Retire
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Retire: was it damaged? photo of the damage, charge the last customer? ─

/** A picked photo, downscaled in the browser (longest side 1600px) before upload. */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = bad;
      i.src = url;
    });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoTile({ photo, caption, picked, onToggle }: { photo: TotePhoto; caption: string; picked?: boolean; onToggle?: () => void }) {
  const body = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={caption} className="aspect-[4/3] w-full rounded-lg object-cover" />
      <span className="mt-1 block text-center text-xs text-slate-400">{caption}</span>
      <span className="block text-center text-[11px] text-slate-500">
        {new Date(photo.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
      </span>
      {onToggle && (
        <span className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full ${picked ? "bg-yellow-400 text-slate-950" : "bg-black/60 text-transparent ring-1 ring-white/60"}`}>
          <Check className="h-4 w-4" />
        </span>
      )}
    </>
  );
  return onToggle ? (
    <button type="button" onClick={onToggle} aria-pressed={picked} className={`relative block w-full rounded-xl p-1 text-left ${picked ? "ring-2 ring-yellow-400" : "ring-1 ring-slate-700"}`}>
      {body}
    </button>
  ) : (
    <div className="relative rounded-xl p-1 ring-1 ring-slate-700">{body}</div>
  );
}

function RetireTote({
  tote,
  startDamaged = false,
  busy,
  onClose,
  onRetire,
}: {
  tote: ManagedTote;
  /** Came from reviewing a flagged check-in: straight to the damage photos */
  startDamaged?: boolean;
  busy: boolean;
  onClose: () => void;
  onRetire: (damaged: boolean, charge: boolean, photoIds: string[], done: string) => void;
}) {
  const [step, setStep] = useState<"damaged" | "photo" | "charge">(startDamaged ? "photo" : "damaged");
  const [info, setInfo] = useState<{ last: DamageCandidate | null; photos: { out: TotePhoto | null; in: TotePhoto | null } } | null>(null);
  const [extra, setExtra] = useState<TotePhoto[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const code = formatToteCode(tote.code);

  const load = async () => {
    const res = await retireCheck(tote.id).catch(() => null);
    const v = res && res.ok ? { last: res.last, photos: res.photos } : { last: null, photos: { out: null, in: null } };
    setInfo(v);
    // The check-in photo is the evidence, unless they take a better one
    if (v.photos.in) setPicked([v.photos.in.id]);
  };
  useEffect(() => {
    if (startDamaged) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const res = await uploadDamagePhoto(tote.id, await shrinkPhoto(file));
      if (!res.ok) setError(res.error);
      else {
        setExtra((x) => [...x, res.photo]);
        setPicked((p) => [...p, res.photo.id].slice(-6));
      }
    } catch {
      setError("That photo didn't upload. Try again.");
    }
    setUploading(false);
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-6)));

  const btn = "flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-bold disabled:opacity-60";
  const last = info?.last ?? null;
  const name = last ? `${last.firstName} ${last.lastName}`.trim() : "";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Retire tote" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-lg font-black">Retire {code}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-slate-400">It comes off your shelf for good, and its code is never issued again.</p>

        {step === "damaged" ? (
          <>
            <p className="pt-1 font-semibold">Was it damaged?</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep("photo");
                  load();
                }}
                className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}
              >
                Yes, damaged
              </button>
              <button type="button" disabled={busy} onClick={() => onRetire(false, false, [], "Tote retired.")} className={`${btn} bg-slate-800 hover:bg-slate-700`}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} No, just retire it
              </button>
            </div>
          </>
        ) : !info ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
        ) : step === "photo" ? (
          <>
            <p className="pt-1 font-semibold">Photo of the damage</p>
            <p className="text-sm text-slate-400">
              {info.photos.in ? "The photo from check-in is picked. Add a closer one if the damage doesn't show well." : "Take a photo that shows the damage clearly."}{" "}
              {last ? "It's emailed to the customer with the charge." : ""}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {info.photos.out && <PhotoTile photo={info.photos.out} caption="When it went out" />}
              {info.photos.in && <PhotoTile photo={info.photos.in} caption="When it came back" picked={picked.includes(info.photos.in.id)} onToggle={() => toggle(info.photos.in!.id)} />}
              {extra.map((p, i) => (
                <PhotoTile key={p.id} photo={p} caption={`Damage photo ${i + 1}`} picked={picked.includes(p.id)} onToggle={() => toggle(p.id)} />
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload(f);
                e.target.value = "";
              }}
            />
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className={`${btn} bg-slate-800 hover:bg-slate-700`}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} {extra.length || info.photos.in ? "Add another photo" : "Take a photo"}
            </button>
            {error && (
              <p className="text-sm text-red-400" role="alert">
                {error}
              </p>
            )}
            <button type="button" disabled={!picked.length || uploading} onClick={() => setStep("charge")} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
              {picked.length ? `Continue with ${picked.length} photo${picked.length === 1 ? "" : "s"}` : "Add a photo to continue"}
            </button>
          </>
        ) : !last ? (
          <>
            <p className="pt-1 text-sm text-slate-300">No customer on record had this tote, so there&apos;s no one to charge.</p>
            <button type="button" disabled={busy} onClick={() => onRetire(true, false, picked, "Tote retired as damaged.")} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Retire as damaged
            </button>
          </>
        ) : (
          <>
            <p className="pt-1 font-semibold">Charge the last customer, {name}?</p>
            {last.cardOnFile ? (
              <>
                <p className="text-sm text-slate-400">
                  {usd(last.feeCents)}, the damaged-tote fee in the agreement {last.firstName} signed, goes on their card on file. We email them notice now, with the photos, and charge it in 48
                  hours. You can call it off until then.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRetire(true, true, picked, `Retired. ${last.firstName} is notified; ${usd(last.feeCents)} goes on their card in 48 hours.`)}
                  className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Charge {name} {usd(last.feeCents)}
                </button>
              </>
            ) : (
              <p className="text-sm text-slate-400">
                {last.firstName} didn&apos;t pay by card, so there&apos;s no card on file. The fee in their agreement is {usd(last.feeCents)}: reach out to collect it.
              </p>
            )}
            <button type="button" disabled={busy} onClick={() => onRetire(true, false, picked, "Tote retired as damaged.")} className={`${btn} bg-slate-800 hover:bg-slate-700`}>
              {!last.cardOnFile && busy && <Loader2 className="h-4 w-4 animate-spin" />} {last.cardOnFile ? "Don’t charge, just retire it" : "Retire as damaged"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Review a check-in the photo check flagged ───────────────────────────

function ReviewFlag({ tote, onClose, onFine, onDamaged }: { tote: ManagedTote; onClose: () => void; onFine: (photoId: string) => void; onDamaged: () => void }) {
  const [flag, setFlag] = useState<{ photoId: string; note: string | null; photos: { out: TotePhoto | null; in: TotePhoto | null } } | null | undefined>(undefined);
  useEffect(() => {
    getToteFlag(tote.id)
      .then((r) => setFlag(r.ok ? r : null))
      .catch(() => setFlag(null));
  }, [tote.id]);
  const btn = "flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-bold";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Review tote" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-lg font-black">{formatToteCode(tote.code)} may be damaged</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        {flag === undefined ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
        ) : !flag ? (
          <p className="text-sm text-slate-400">Nothing to review on this tote.</p>
        ) : (
          <>
            <p className="text-sm text-amber-200">{flag.note ?? "The photo check spotted possible damage."}</p>
            <div className="grid grid-cols-2 gap-2">
              {flag.photos.out && <PhotoTile photo={flag.photos.out} caption="When it went out" />}
              {flag.photos.in && <PhotoTile photo={flag.photos.in} caption="When it came back" />}
            </div>
            <p className="text-xs text-slate-500">Have a look at the tote itself before you decide.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onDamaged} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
                It&apos;s damaged
              </button>
              <button type="button" onClick={() => onFine(flag.photoId)} className={`${btn} bg-slate-800 hover:bg-slate-700`}>
                It&apos;s fine
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
