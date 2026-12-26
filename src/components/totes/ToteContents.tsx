"use client";

// One tote's contents: its name and room, a photo that lists what's inside,
// and the list itself. Used by the page a tote's label opens and by the
// packing list on a customer's rental page (which passes `rental`, its
// private link's key). Colors and corners come from the site around it.

import { useRef, useState } from "react";
import { Camera, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { addMoveItems, deleteMoveItem, scanToteContents, updateMoveTote, type MoveItem } from "@/app/actions/tote-moves";

const field =
  "w-full rounded-[var(--r-in,12px)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#66758A] focus:border-[var(--deep,#0E1A2B)] focus:ring-2 focus:ring-[#0E1A2B]/15";
const btn = "flex min-h-12 items-center justify-center gap-2 rounded-[var(--r-btn,12px)] bg-[var(--deep,#0E1A2B)] px-5 text-base font-bold text-white hover:brightness-125 disabled:opacity-60";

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

const ROOMS = ["Kitchen", "Living Room", "Dining Room", "Primary Bedroom", "Kids Bedroom", "Guest Bedroom", "Bathroom", "Office", "Garage", "Laundry", "Basement", "Attic", "Outdoor"];

export interface ToteSoFar {
  moveToteId: string;
  nickname: string | null;
  room: string | null;
  items: MoveItem[];
}

export default function ToteContents({ tote, rental, readOnly = false, onChange }: { tote: ToteSoFar; rental?: string; readOnly?: boolean; onChange?: (t: Partial<ToteSoFar>) => void }) {
  const [items, setItemsNow] = useState<MoveItem[]>(tote.items);
  const [meta, setMeta] = useState({ nickname: tote.nickname ?? "", room: tote.room ?? "" });
  const [savedMeta, setSavedMeta] = useState(meta);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [scanning, setScanning] = useState<{ done: number; total: number } | null>(null);
  const [added, setAdded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);
  // Several photos save one after another: always add to the newest list
  const latest = useRef(items);
  const setItems = (next: MoveItem[]) => {
    latest.current = next;
    setItemsNow(next);
    onChange?.({ items: next });
  };
  const metaDirty = meta.nickname !== savedMeta.nickname || meta.room !== savedMeta.room;
  const keepMeta = (m: typeof meta) => {
    setSavedMeta(m);
    onChange?.({ nickname: m.nickname || null, room: m.room || null });
  };

  const saveMeta = async () => {
    const r = await updateMoveTote(tote.moveToteId, meta, rental).catch(() => ({ ok: false as const, error: "The name and room didn't save. Try again." }));
    if (r.ok) keepMeta(meta);
    else setError(r.error);
  };

  // One or more photos: each one's items are saved straight away; the
  // room and name typed above steer the categories, so save those first.
  const photos = async (files: File[]) => {
    if (metaDirty) await saveMeta();
    setError("");
    setAdded(0);
    let total = 0;
    for (let i = 0; i < files.length; i++) {
      setScanning({ done: i, total: files.length });
      const failed = { ok: false as const, error: "We couldn't read that photo. Try again, or type the items in." };
      const res = await photoBase64(files[i])
        .then((p) => scanToteContents(tote.moveToteId, p, rental))
        .catch(() => failed);
      if (!res.ok) {
        setError(res.error);
        continue;
      }
      total += res.items.length;
      setItems([...latest.current, ...res.items]);
      const next = { nickname: res.nickname ?? meta.nickname, room: res.room ?? meta.room };
      setMeta(next);
      keepMeta(next);
    }
    setScanning(null);
    setAdded(total);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await addMoveItems(tote.moveToteId, [{ name, quantity: Number(qty) }], rental).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setItems([...latest.current, ...res.items]);
    setName("");
    setQty("1");
    itemRef.current?.focus();
  };

  // Grouped by kind once there's more than one
  const groups = Object.entries(
    items.reduce<Record<string, MoveItem[]>>((acc, i) => {
      (acc[i.category || "Other"] ??= []).push(i);
      return acc;
    }, {}),
  ).sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
      {!readOnly && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            aria-label="Photo of what's inside"
            onChange={(e) => {
              const fs = Array.from(e.target.files ?? []).slice(0, 8);
              if (fs.length) photos(fs);
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!!scanning} className={`${btn} w-full text-lg`}>
            {scanning ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
            {scanning ? (scanning.total > 1 ? `Reading photo ${scanning.done + 1} of ${scanning.total}` : "Reading your photo") : "Take a photo of what's inside"}
          </button>
          <p className="mt-2 text-sm text-[#56657B]">Take it before you close the lid. We&apos;ll write the list for you to check.</p>
          {added > 0 && (
            <p className="mt-3 flex items-center gap-2 rounded-[var(--r-in,12px)] bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200" role="status">
              <Check className="h-4 w-4 shrink-0" aria-hidden /> Added {added} {added === 1 ? "item" : "items"} from your photo. Remove anything we got wrong.
            </p>
          )}

          <form onSubmit={add} className="mt-4 flex gap-2">
            <input ref={itemRef} className={field.replace("w-full", "min-w-0 flex-1")} value={name} onChange={(e) => setName(e.target.value)} placeholder="Or type an item" aria-label="Item" maxLength={80} required />
            <input className={field.replace("w-full", "w-16 shrink-0 text-center")} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} aria-label="How many" />
            <button type="submit" disabled={busy} className={btn} aria-label="Add item">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Plus className="h-5 w-5" aria-hidden />}
            </button>
          </form>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-sm font-bold">
              Name
              <input className={`${field} mt-1 font-normal`} value={meta.nickname} onChange={(e) => setMeta((m) => ({ ...m, nickname: e.target.value }))} onBlur={() => metaDirty && saveMeta()} placeholder="Emma's toys" maxLength={40} />
            </label>
            <label className="text-sm font-bold">
              Room it goes to
              <input className={`${field} mt-1 font-normal`} value={meta.room} onChange={(e) => setMeta((m) => ({ ...m, room: e.target.value }))} onBlur={() => metaDirty && saveMeta()} placeholder="Kitchen" list="tote-rooms" maxLength={40} />
            </label>
            <datalist id="tote-rooms">
              {ROOMS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>
        </>
      )}
      {error && (
        <p className="mt-3 text-sm font-semibold text-red-700" role="alert">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-5 text-[#56657B]">{readOnly ? "Nothing was listed for this tote." : "Nothing listed in this one yet."}</p>
      ) : (
        groups.map(([cat, rows]) => (
          <section key={cat} className="mt-4">
            {groups.length > 1 && <h4 className="mb-1 text-sm font-bold text-[#56657B]">{cat}</h4>}
            <ul className="divide-y divide-[#E6EAF0] rounded-[var(--r-in,12px)] bg-white ring-1 ring-[var(--line,#E1E5EA)]">
              {rows.map((i) => (
                <li key={i.id} className="flex min-h-12 items-center gap-3 pl-4">
                  <span className="min-w-0 flex-1 py-2">{i.name}</span>
                  {i.quantity > 1 && <span className="tabular-nums text-[#56657B]">{i.quantity}</span>}
                  {readOnly ? (
                    <span className="w-2" />
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove ${i.name}`}
                      onClick={async () => {
                        const r = await deleteMoveItem(i.id, rental).catch(() => ({ ok: false as const }));
                        if (r.ok) setItems(latest.current.filter((y) => y.id !== i.id));
                        else setError(`Couldn't remove ${i.name}. Try again.`);
                      }}
                      className="flex h-12 w-12 items-center justify-center text-[#66758A] hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
