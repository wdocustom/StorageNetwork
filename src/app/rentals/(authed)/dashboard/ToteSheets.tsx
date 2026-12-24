"use client";

// The Totes area's two pop-ups: retiring a tote (with the damage photos and
// the charge to whoever had it last), and reviewing a check-in that looked
// damaged.

import { useEffect, useRef, useState } from "react";
import { Camera, Check, Loader2, X } from "lucide-react";
import { getToteFlag, retireCheck, uploadDamagePhoto, type ManagedTote } from "@/app/actions/tote-manager";
import type { DamageCandidate } from "@/lib/server/tote-damage";
import type { TotePhoto } from "@/lib/server/tote-photos";
import { formatCents as usd } from "@/lib/tote-business";
import { formatToteCode } from "@/lib/tote-codes";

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

export function RetireTote({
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

export function ReviewFlag({ tote, onClose, onFine, onDamaged }: { tote: ManagedTote; onClose: () => void; onFine: (photoId: string) => void; onDamaged: () => void }) {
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
