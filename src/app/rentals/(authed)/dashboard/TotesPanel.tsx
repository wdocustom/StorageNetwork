"use client";

// Totes tab: the tote manager (a $25/mo add-on). Without the add-on it's a
// sneak peek with sample totes; with it, every tote the business owns, each
// with a platform-unique code and its own QR label.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Pencil, Plus, Printer, QrCode, RefreshCw, Search, Trash2, X } from "lucide-react";
import {
  addTotes,
  listAssignableBookings,
  listMyTotes,
  retireTote,
  startTotesAddon,
  swapToteCode,
  updateTote,
  type ManagedTote,
} from "@/app/actions/tote-manager";
import { MOVE_INVENTORY_PRICE_CENTS, TOTES_ADDON_PRICE_CENTS, formatCents } from "@/lib/tote-business";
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

export default function TotesPanel({ slug }: { slug: string }) {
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
  return data.addonActive ? <Manager totes={data.totes} reload={reload} appUrl={appUrl} slug={slug} /> : <SneakPeek />;
}

// ── Sneak peek + enable ──────────────────────────────────────────────────

function SneakPeek() {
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
  return (
    <div className="space-y-4">
      <section className={card}>
        <h2 className="text-xl font-extrabold">Know where every tote is</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-300">
          <li>Every tote gets its own QR label and ID, unique across the whole network, so you know which totes are on the shelf, out, and with whom.</li>
          <li>
            Your customers scan a tote to list what&apos;s inside, by photo or by hand, then search their move for any item. They pay{" "}
            {formatCents(MOVE_INVENTORY_PRICE_CENTS)} once per move; once they start, only they can see the contents.
          </li>
          <li>Retire a worn-out tote or swap a damaged label for a new code at any time. Codes are never reused.</li>
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={enable} disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add the tote manager for {formatCents(TOTES_ADDON_PRICE_CENTS)}/month
          </button>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
        </div>
      </section>
      <div className="relative">
        <p className="mb-2 text-xs text-slate-500">Preview with sample totes</p>
        <ul className="pointer-events-none space-y-2 opacity-60" aria-hidden>
          {SAMPLE.map((t) => (
            <ToteRow key={t.id} tote={t} />
          ))}
        </ul>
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
      {tote.in_move && <span className="rounded-full bg-yellow-400/15 px-2 py-0.5 text-xs font-bold text-yellow-300">customer inventory</span>}
      <span className="min-w-0 flex-1 truncate text-sm text-slate-400">
        {[tote.label, tote.booking_customer ? `with ${tote.booking_customer}` : null].filter(Boolean).join(" · ")}
      </span>
      {actions}
    </li>
  );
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
                  {t.status !== "retired" && (
                    <IconBtn label="Edit" onClick={() => setEditing(t)}>
                      <Pencil className="h-4 w-4" />
                    </IconBtn>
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
          <p className="mt-2 text-center text-xs text-slate-500">Scanning opens this tote&apos;s page: your customer can inventory it for their move.</p>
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
            if (!window.confirm(`Retire ${formatToteCode(editing.code)} for good? Its code is never issued again.`)) return;
            run("retire", () => retireTote(editing.id), "Tote retired.").then(() => setEditing(null));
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
        {f.status === "available" && tote.in_move && (
          <p className="text-xs text-yellow-300">Putting it back on the shelf ends the last customer&apos;s inventory for this tote.</p>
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
