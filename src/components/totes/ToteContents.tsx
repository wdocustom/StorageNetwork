"use client";

// One scanned tote, step by step: a photo of what's inside, then the list it
// made to check, its room, and on to the next tote. Used by the page a tote's label opens and by the
// packing list on a customer's rental page (which passes `rental`, its
// private link's key). Colors and corners come from the site around it.

import { useRef, useState } from "react";
import { Camera, Check, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { PhotoArt } from "@/components/totes/PackingArt";
import { RoomForm } from "@/components/totes/RoomForm";
import { useFresh } from "@/components/totes/useFresh";
import { roomChoices, sameRoom, type Room } from "@/lib/tote-rooms";
import { addMoveItems, deleteMoveItem, getMoveTote, renameRoom, scanToteContents, updateMoveTote, type MoveItem } from "@/app/actions/tote-moves";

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

export interface ToteSoFar {
  moveToteId: string;
  nickname: string | null;
  room: string | null;
  items: MoveItem[];
}

export default function ToteContents({ tote, rooms: startRooms, rental, lid, next: nextTote, readOnly = false, onChange }: { tote: ToteSoFar; /** Rooms already on their totes */ rooms: Room[]; rental?: string; lid: string; /** The button that scans the next one */ next?: React.ReactNode; readOnly?: boolean; onChange?: (t: Partial<ToteSoFar>) => void }) {
  const [items, setItemsNow] = useState<MoveItem[]>(tote.items);
  const [meta, setMeta] = useState({ nickname: tote.nickname ?? "", room: tote.room ?? "" });
  const [savedMeta, setSavedMeta] = useState(meta);
  const [rooms, setRooms] = useState(startRooms);
  const [naming, setNaming] = useState<"add" | "rename" | null>(null);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [scanning, setScanning] = useState<{ done: number; total: number } | null>(null);
  const [added, setAdded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  // The photo being read, so they see it while they wait
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);
  // Several photos save one after another: always add to the newest list
  const latest = useRef(items);
  // Counts changes made here, so a slower look at the server can't undo one
  const changes = useRef(0);
  const setItems = (all: MoveItem[]) => {
    changes.current++;
    const next = all.filter((i, n) => all.findIndex((x) => x.id === i.id) === n);
    latest.current = next;
    setItemsNow(next);
    onChange?.({ items: next });
  };
  const metaDirty = meta.nickname !== savedMeta.nickname || meta.room !== savedMeta.room;
  const keepMeta = (m: typeof meta) => {
    changes.current++;
    setSavedMeta(m);
    onChange?.({ nickname: m.nickname || null, room: m.room || null });
  };

  const saveMeta = async (m = meta) => {
    // Only what changed here: the other may just have been set on another phone
    const changed = { ...(m.nickname !== savedMeta.nickname && { nickname: m.nickname }), ...(m.room !== savedMeta.room && { room: m.room }) };
    const r = await updateMoveTote(tote.moveToteId, changed, rental).catch(() => ({ ok: false as const, error: "The name and room didn't save. Try again." }));
    if (r.ok) keepMeta(m);
    else setError(r.error);
    return r;
  };

  // Someone else may be packing this one too
  const look = async () => {
    if (scanning || busy) return;
    const before = changes.current;
    const now = await getMoveTote(tote.moveToteId, rental).catch(() => null);
    if (!now || before !== changes.current) return;
    setRooms(now.rooms);
    const m = { nickname: now.tote.nickname ?? "", room: now.tote.room ?? "" };
    // Not over a name they're typing
    setMeta((cur) => (cur.nickname === savedMeta.nickname && cur.room === savedMeta.room ? m : cur));
    setSavedMeta(m);
    latest.current = now.tote.items;
    setItemsNow(now.tote.items);
    onChange?.({ items: now.tote.items, nickname: now.tote.nickname, room: now.tote.room });
  };
  useFresh(look, !readOnly);

  // One or more photos: each one's items are saved straight away; the
  // room and name typed above steer the categories, so save those first.
  const photos = async (files: File[]) => {
    if (metaDirty) await saveMeta();
    setError("");
    setAdded(0);
    let total = 0;
    for (let i = 0; i < files.length; i++) {
      setScanning({ done: i, total: files.length });
      const shown = URL.createObjectURL(files[i]);
      setPreview(shown);
      const failed = { ok: false as const, error: "We couldn't read that photo. Try again, or type the items in." };
      const res = await photoBase64(files[i])
        .then((p) => scanToteContents(tote.moveToteId, p, rental))
        .catch(() => failed);
      URL.revokeObjectURL(shown);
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
    setPreview(null);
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

  const file = (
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
  );
  const reading = scanning && (
    <div className="relative mt-4 overflow-hidden rounded-[var(--r-in,12px)] bg-[var(--deep,#0E1A2B)]" role="status">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview && <img src={preview} alt="" className="h-64 w-full object-cover opacity-50" />}
      <p className="absolute inset-0 flex items-center justify-center gap-2 px-4 text-center text-lg font-extrabold text-white">
        <Loader2 className="h-6 w-6 shrink-0 animate-spin" aria-hidden />
        {scanning.total > 1 ? `Writing your list, photo ${scanning.done + 1} of ${scanning.total}` : "Writing your list"}
      </p>
    </div>
  );
  const typeIn = (
    <form onSubmit={add} className="mt-4 flex gap-2">
      <input ref={itemRef} className={field.replace("w-full", "min-w-0 flex-1")} value={name} onChange={(e) => setName(e.target.value)} placeholder={items.length ? "Add something else" : "Coffee maker"} aria-label="Item" maxLength={80} required />
      <input className={field.replace("w-full", "w-16 shrink-0 text-center")} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} aria-label="How many" />
      <button type="submit" disabled={busy} className={btn} aria-label="Add item">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Plus className="h-5 w-5" aria-hidden />}
      </button>
    </form>
  );
  const problem = error && (
    <p className="mt-3 font-semibold text-red-700" role="alert">
      {error}
    </p>
  );

  // Scanned, nothing in it yet: one thing to do
  if (!readOnly && !items.length) {
    return (
      <>
        <Steps at={2} />
        {file}
        {reading || (
          <div className="mt-4 rounded-[var(--r-in,12px)] bg-[var(--page,#F1F4F8)] px-4 pt-4">
            <PhotoArt lid={lid} className="mx-auto block h-auto w-full max-w-[260px] pb-4" />
          </div>
        )}
        <h3 className="mt-4 text-xl font-extrabold">Take a photo of what&apos;s inside</h3>
        <p className="mt-1 text-[#3F5068]">Fill the tote, then take it from above before you close the lid. We&apos;ll write the list for you.</p>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={!!scanning} className={`${btn} mt-4 w-full text-lg`}>
          <Camera className="h-5 w-5" aria-hidden /> Take the photo
        </button>
        {typing ? (
          typeIn
        ) : (
          <button type="button" onClick={() => setTyping(true)} disabled={!!scanning} className="mt-1 min-h-12 w-full font-bold underline underline-offset-4 disabled:opacity-60">
            Type it in instead
          </button>
        )}
        {problem}
      </>
    );
  }

  // This tote only
  const setRoom = async (room: string) => {
    const m = { ...meta, room };
    setMeta(m);
    const r = await saveMeta(m);
    if (r.ok) {
      const others = rooms.map((x) => (x.name === meta.room ? { ...x, count: x.count - 1 } : x)).filter((x) => x.count > 0);
      const into = others.find((x) => x.name === room);
      setRooms(!room ? others : into ? others.map((x) => (x === into ? { ...x, count: x.count + 1 } : x)) : [...others, { name: room, count: 1 }]);
    }
    return r;
  };
  const renameAll = async (to: string) => {
    const from = meta.room;
    const r = await renameRoom(tote.moveToteId, from, to, rental);
    if (r.ok) {
      setMeta((m) => ({ ...m, room: to }));
      keepMeta({ ...savedMeta, room: to });
      setRooms((l) => l.map((x) => (x.name === from ? { ...x, name: to } : x)));
    }
    return r;
  };
  const inRoom = rooms.find((r) => r.name === meta.room)?.count ?? 1;
  // Typing a room they have picks it
  const setTyped = (to: string) => setRoom(rooms.find((r) => sameRoom(r.name, to))?.name ?? to);
  const bedroom = /bedroom$/i.test(meta.room);
  return (
    <>
      {!readOnly && (
        <>
          <Steps at={3} />
          {file}
          {added > 0 && !scanning && (
            <p className="mt-4 flex items-center gap-2 rounded-[var(--r-in,12px)] bg-emerald-50 p-3 font-semibold text-emerald-900 ring-1 ring-emerald-200" role="status">
              <Check className="h-5 w-5 shrink-0" aria-hidden /> We listed {added} {added === 1 ? "thing" : "things"}. Remove anything we got wrong.
            </p>
          )}
          {reading}
        </>
      )}
      {problem}

      {items.length === 0 ? (
        <p className="mt-5 text-[#56657B]">Nothing was listed for this tote.</p>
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
      {!readOnly && (
        <>
          {typeIn}
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!!scanning} className="mt-2 flex min-h-12 items-center gap-2 font-bold underline underline-offset-4 disabled:opacity-60">
            <Camera className="h-5 w-5" aria-hidden /> Add another photo
          </button>
          <fieldset className="mt-4">
            <legend className="text-lg font-extrabold">Which room is it going to?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {roomChoices(rooms, meta.room).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={r === meta.room}
                  onClick={() => {
                    setNaming(null);
                    setRoom(r === meta.room ? "" : r);
                  }}
                  className={`min-h-11 rounded-full px-4 font-bold ring-1 ${r === meta.room ? "bg-[var(--deep,#0E1A2B)] text-white ring-[var(--deep,#0E1A2B)]" : "bg-white ring-[#C9D3E0] hover:bg-[#F1F4F8]"}`}
                >
                  {r}
                </button>
              ))}
              <button type="button" aria-expanded={naming === "add"} onClick={() => setNaming(naming === "add" ? null : "add")} className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[#66758A] px-4 font-bold hover:bg-[#F1F4F8]">
                <Plus className="h-4 w-4" aria-hidden /> Add a room
              </button>
            </div>
            {meta.room && !naming && (
              <button type="button" onClick={() => setNaming("rename")} className="mt-1 flex min-h-11 items-center gap-2 font-bold underline underline-offset-4">
                <Pencil className="h-4 w-4" aria-hidden /> {bedroom ? "Whose room is it? Name it" : `Rename ${meta.room}`}
              </button>
            )}
            {naming === "add" && <RoomForm key="add" label="What's the room called?" onClose={() => setNaming(null)} saves={[{ text: "Add room", save: setTyped }]} />}
            {naming === "rename" && meta.room && (
              <RoomForm
                key="rename"
                label={bedroom ? "Whose room is it?" : `New name for ${meta.room}`}
                start={meta.room}
                onClose={() => setNaming(null)}
                saves={inRoom > 1 ? [{ text: inRoom === 2 ? "Rename on both totes" : `Rename on all ${inRoom} totes`, save: renameAll }, { text: "Just this tote", save: setTyped }] : [{ text: "Save", save: renameAll }]}
              />
            )}
          </fieldset>
          <label className="mt-5 block text-lg font-extrabold">
            What do you call this tote?
            <input className={`${field} mt-2 font-normal`} value={meta.nickname} onChange={(e) => setMeta((m) => ({ ...m, nickname: e.target.value }))} onBlur={() => metaDirty && saveMeta()} placeholder="Emma's toys" maxLength={40} />
          </label>
          {nextTote && <div className="mt-6">{nextTote}</div>}
        </>
      )}
    </>
  );
}

/** Where they are: scan, photo, check */
function Steps({ at }: { at: 2 | 3 }) {
  return (
    <ol className="flex gap-2">
      {["Scan", "Photo", "Check the list"].map((t, i) => {
        const done = i + 1 < at;
        const on = i + 1 === at;
        return (
          <li key={t} aria-current={on ? "step" : undefined} className={`flex-1 border-t-4 pt-1.5 text-sm font-bold ${done || on ? "border-[var(--deep,#0E1A2B)]" : "border-[#D5DDE7] text-[#56657B]"}`}>
            <span className="flex items-center gap-1">
              {t} {done && <Check className="h-4 w-4" aria-label="done" />}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
