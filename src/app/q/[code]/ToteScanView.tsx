"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Check, Loader2, Lock, Plus, Search, Trash2 } from "lucide-react";
import {
  addMoveItems,
  addToteToMove,
  confirmToteMove,
  deleteMoveItem,
  startToteMove,
  updateMoveTote,
  type MoveItem,
  type ToteScan,
} from "@/app/actions/tote-moves";
import { MOVE_INVENTORY_PRICE_CENTS, formatCents } from "@/lib/tote-business";
import { formatToteCode } from "@/lib/tote-codes";
import ToteBrandBar from "../ToteBrandBar";

const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-slate-900 outline-none placeholder:text-stone-400 focus:border-slate-900";
const btn = "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-base font-bold text-white hover:bg-slate-800 disabled:opacity-60";

function Shell({ scan, children }: { scan: ToteScan; children: React.ReactNode }) {
  const brand = scan.kind === "invalid" ? null : scan.brand;
  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <ToteBrandBar brand={brand} />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {scan.kind !== "invalid" && <p className="font-mono text-sm font-bold tracking-wider text-stone-500">Tote {formatToteCode(scan.code)}</p>}
        {children}
        {brand && (
          <p className="mt-12 border-t border-stone-200 pt-5 text-sm text-stone-500">
            Totes from {brand.name}.{" "}
            <a href={brand.bookingUrl} className="font-semibold text-slate-800 underline">
              Rent totes for your move
            </a>
            {brand.phone && <> or call {brand.phone}</>}.
          </p>
        )}
      </main>
    </div>
  );
}

export default function ToteScanView({ scan }: { scan: ToteScan }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState("");

  // Back from Stripe: record the payment, then show the tote as theirs.
  useEffect(() => {
    const session = new URLSearchParams(window.location.search).get("started");
    if (!session) return;
    setConfirming(true);
    confirmToteMove(session)
      .then(({ status }) => {
        window.history.replaceState(null, "", window.location.pathname);
        if (status === "pending") setNote("Your payment is still processing. This page updates once it lands.");
        else if (status === "unknown") setNote("We couldn't find that payment. If you were charged, reply to your receipt and we'll sort it out.");
        router.refresh();
      })
      .finally(() => setConfirming(false));
  }, [router]);

  if (confirming) {
    return (
      <Shell scan={scan}>
        <p className="mt-10 flex items-center gap-2 text-lg">
          <Loader2 className="h-5 w-5 animate-spin" /> Setting up your move…
        </p>
      </Shell>
    );
  }

  return (
    <Shell scan={scan}>
      {note && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">{note}</p>}
      {scan.kind === "invalid" && (
        <>
          <h1 className="mt-6 text-3xl font-black">We don&apos;t recognize this code</h1>
          <p className="mt-2 text-lg text-stone-600">Check the label and try scanning again.</p>
        </>
      )}
      {scan.kind === "retired" && (
        <>
          <h1 className="mt-2 text-3xl font-black">This tote label was retired</h1>
          <p className="mt-2 text-lg text-stone-600">The tote has a new label now. If you rented it, look for its new QR code.</p>
        </>
      )}
      {scan.kind === "private" && (
        <>
          <span className="mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white">
            <Lock className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-3xl font-black">This tote is private</h1>
          <p className="mt-2 text-lg text-stone-600">
            It&apos;s part of someone&apos;s move, and only they can see what&apos;s inside. If it&apos;s yours, open the link from your move inventory email on
            this phone.
          </p>
        </>
      )}
      {scan.kind === "open" && <Open code={scan.code} hasMove={scan.hasMove} />}
      {scan.kind === "mine" && <Mine scan={scan} />}
    </Shell>
  );
}

// ── Not in a move yet: what this does, and start ─────────────────────────

function Open({ code, hasMove }: { code: string; hasMove: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await startToteMove(code, email).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    window.location.href = res.url;
  };
  const add = async () => {
    setBusy(true);
    setError("");
    const res = await addToteToMove(code).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  return (
    <>
      <h1 className="mt-2 text-[34px] font-black leading-tight">Know what&apos;s in every tote.</h1>
      <p className="mt-3 text-lg leading-relaxed text-stone-600">
        Moving with these totes? Give each one a list of what&apos;s inside, then find anything in seconds when you unpack.
      </p>
      <ol className="mt-6 space-y-4">
        {[
          ["Scan a tote", "Its QR code opens its own page, like this one."],
          ["Snap a photo of what's inside", "AI lists the items for you. Fix anything it gets wrong, or type items in."],
          ["Search your whole move", "Looking for the coffee maker? Search, and see which tote it's in and which room it went to."],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">{i + 1}</span>
            <div>
              <p className="text-lg font-bold">{t}</p>
              <p className="text-stone-600">{d}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 flex items-start gap-2 rounded-xl bg-white p-4 text-stone-700 ring-1 ring-stone-200">
        <Lock className="mt-0.5 h-5 w-5 shrink-0" />
        Private to you. Once a tote is in your move, scanning it from anyone else&apos;s phone shows nothing inside.
      </p>

      {hasMove ? (
        <div className="mt-6">
          <button type="button" onClick={add} disabled={busy} className={`${btn} w-full`}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />} Add this tote to my move
          </button>
          <Link href="/q" className="mt-3 block text-center font-semibold underline">
            Open my move
          </Link>
        </div>
      ) : (
        <form onSubmit={start} className="mt-6 space-y-3">
          <input className={field} type="email" required placeholder="Your email" aria-label="Your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button type="submit" disabled={busy} className={`${btn} w-full`}>
            {busy && <Loader2 className="h-5 w-5 animate-spin" />} Start for {formatCents(MOVE_INVENTORY_PRICE_CENTS)}
          </button>
          <p className="text-sm text-stone-500">One payment covers every tote in your move. We email you a private link to open it on any device.</p>
        </form>
      )}
      {error && (
        <p className="mt-3 text-sm font-semibold text-red-600" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

// ── Theirs: the contents ─────────────────────────────────────────────────

/** Shrink a photo to ≤1280px JPEG and return raw base64 (what the scan API takes). */
async function photoBase64(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Mine({ scan }: { scan: Extract<ToteScan, { kind: "mine" }> }) {
  const [items, setItems] = useState<MoveItem[]>(scan.items);
  const [meta, setMeta] = useState({ nickname: scan.nickname ?? "", room: scan.room ?? "" });
  const [savedMeta, setSavedMeta] = useState(false);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<{ name: string; quantity: number; category: string; keep: boolean }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const add = async (rows: { name: string; quantity?: number; category?: string }[]) => {
    setBusy(true);
    setError("");
    const res = await addMoveItems(scan.moveToteId, rows).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setItems((x) => [...x, ...res.items]);
    return true;
  };
  const photo = async (file: File) => {
    setScanning(true);
    setError("");
    setFound(null);
    try {
      const res = await fetch("/api/inventory/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: await photoBase64(file) }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.items)) throw new Error(data.error || "scan failed");
      if (data.items.length === 0) setError("Nothing recognizable in that photo. Try again with the lid off and good light, or type items in.");
      else setFound(data.items.map((i: { name: string; quantity: number; category: string }) => ({ ...i, keep: true })));
      if (data.toteDescription && !meta.nickname) setMeta((m) => ({ ...m, nickname: String(data.toteDescription).slice(0, 40) }));
    } catch {
      setError("The photo scan didn't work. Try again, or type items in.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <input className={field} value={meta.nickname} onChange={(e) => { setMeta((m) => ({ ...m, nickname: e.target.value })); setSavedMeta(false); }} placeholder="Name, e.g. Kitchen stuff" aria-label="Tote name" maxLength={40} />
        <input className={field} value={meta.room} onChange={(e) => { setMeta((m) => ({ ...m, room: e.target.value })); setSavedMeta(false); }} placeholder="Room it goes to" aria-label="Room" maxLength={40} />
      </div>
      {(meta.nickname !== (scan.nickname ?? "") || meta.room !== (scan.room ?? "")) && !savedMeta && (
        <button type="button" onClick={() => updateMoveTote(scan.moveToteId, meta).then(() => setSavedMeta(true))} className="mt-2 text-sm font-semibold underline">
          Save name and room
        </button>
      )}

      <div className="mt-5 flex gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) photo(f);
            e.target.value = "";
          }}
        />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={scanning} className={`${btn} flex-1`}>
          {scanning ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />} {scanning ? "Looking…" : "Photo of what's inside"}
        </button>
        <Link href="/q" className="flex min-h-12 items-center gap-1.5 rounded-xl px-4 font-bold ring-1 ring-stone-300 hover:bg-white" aria-label="Search my move">
          <Search className="h-5 w-5" />
        </Link>
      </div>

      {found && (
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
          <p className="font-bold">Found in the photo</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {found.map((f, i) => (
              <li key={i} className="flex items-center gap-3 py-2">
                <input type="checkbox" checked={f.keep} onChange={(e) => setFound((x) => x!.map((y, j) => (j === i ? { ...y, keep: e.target.checked } : y)))} aria-label={`Keep ${f.name}`} className="h-5 w-5" />
                <span className="flex-1">{f.name}</span>
                <span className="text-stone-500">×{f.quantity}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy || !found.some((f) => f.keep)}
            onClick={async () => (await add(found.filter((f) => f.keep))) && setFound(null)}
            className={`${btn} mt-3 w-full`}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} Add {found.filter((f) => f.keep).length} items
          </button>
        </div>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await add([{ name, quantity: Number(qty) }])) {
            setName("");
            setQty("1");
          }
        }}
        className="mt-4 flex gap-2"
      >
        <input className={`${field.replace("w-full", "min-w-0 flex-1")}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Add an item" aria-label="Item" maxLength={80} required />
        <input className={`${field.replace("w-full", "w-16 shrink-0")}`} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} aria-label="How many" />
        <button type="submit" disabled={busy} className={btn} aria-label="Add item">
          <Plus className="h-5 w-5" />
        </button>
      </form>
      {error && <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{error}</p>}

      <h2 className="mt-6 text-xl font-extrabold">Inside ({items.reduce((s, i) => s + i.quantity, 0)})</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-stone-500">Nothing listed yet. Take a photo of what&apos;s inside, or add items above.</p>
      ) : (
        <ul className="mt-2 divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex-1">{i.name}</span>
              <span className="text-stone-500">×{i.quantity}</span>
              <button
                type="button"
                aria-label={`Remove ${i.name}`}
                onClick={async () => {
                  const r = await deleteMoveItem(i.id);
                  if (r.ok) setItems((x) => x.filter((y) => y.id !== i.id));
                }}
                className="text-stone-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
