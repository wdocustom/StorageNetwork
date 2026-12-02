"use client";

// Loading an order: scan the QR label on every tote that goes out, with a
// running 1/20, 2/20… count until the order has all its totes. Uses the
// phone's rear camera; decodes with the built-in BarcodeDetector where the
// browser has one (Android Chrome) and jsQR everywhere else (iPhone Safari).

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { CheckCircle2, Keyboard, Loader2, X } from "lucide-react";
import { getOrderTotes, removeToteFromOrder, scanToteOut, type OrderTotes } from "@/app/actions/tote-manager";
import { formatToteCode } from "@/lib/tote-codes";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

function beep(ok: boolean) {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.12 : 0.3));
    setTimeout(() => ctx.close(), 500);
  } catch {
    /* no audio */
  }
  navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
}

export default function DispatchScanner({
  bookingId,
  customer,
  onClose,
  onProgress,
}: {
  bookingId: string;
  customer: string;
  onClose: () => void;
  onProgress: (scanned: number) => void;
}) {
  const [state, setState] = useState<OrderTotes | null>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "blocked">("starting");
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const last = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const doneRef = useRef(false);

  const required = state?.required ?? 0;
  const count = state?.scanned.length ?? 0;
  const done = !!state && count >= required;
  doneRef.current = done;

  useEffect(() => {
    getOrderTotes(bookingId).then((r) => (r.ok ? setState({ required: r.required, scanned: r.scanned }) : setFlash({ ok: false, text: r.error })));
  }, [bookingId]);

  const submit = useCallback(
    async (value: string) => {
      if (busy.current || doneRef.current) return;
      const now = Date.now();
      if (value === last.current.value && now - last.current.at < 2500) return;
      last.current = { value, at: now };
      busy.current = true;
      const r = await scanToteOut(bookingId, value).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
      busy.current = false;
      if (!r.ok) {
        beep(false);
        setFlash({ ok: false, text: r.error });
        return;
      }
      beep(!r.already);
      setState({ required: r.required, scanned: r.scanned });
      onProgress(r.scanned.length);
      setFlash({ ok: true, text: r.already ? `${formatToteCode(r.code)} is already on this order` : `${formatToteCode(r.code)} added` });
    },
    [bookingId, onProgress],
  );

  // Camera + decode loop
  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const detector = BD ? new BD({ formats: ["qr_code"] }) : null;
    let lastTick = 0;

    const tick = async (t: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const v = video.current;
      if (!v || v.readyState < 2 || t - lastTick < 180 || busy.current || doneRef.current) return;
      lastTick = t;
      try {
        if (detector) {
          const found = await detector.detect(v);
          if (found[0]?.rawValue) submit(found[0].rawValue);
          return;
        }
        const w = 640;
        const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
        canvas.width = w;
        canvas.height = h;
        ctx!.drawImage(v, 0, 0, w, h);
        const img = ctx!.getImageData(0, 0, w, h);
        const qr = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
        if (qr?.data) submit(qr.data);
      } catch {
        /* keep scanning */
      }
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setCamera("on");
        raf = requestAnimationFrame(tick);
      } catch {
        setCamera("blocked");
        setTyping(true);
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [submit]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  const pct = required ? Math.min(100, (count / required) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white" role="dialog" aria-modal="true" aria-label={`Scan totes for ${customer}`}>
      <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">Load {customer}&apos;s order</p>
          <p className="text-xs text-slate-400">Scan the QR label on every tote that goes out.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* The ticker */}
      <div className="px-4 pt-4">
        <p className="text-center font-black tabular-nums" style={{ fontSize: "56px", lineHeight: 1 }} aria-live="polite">
          {state ? `${count} / ${required}` : "…"}
        </p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-800">
          <div className={`h-full rounded-full transition-all ${done ? "bg-emerald-400" : "bg-yellow-400"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-4 py-4">
        {done ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <CheckCircle2 className="h-20 w-20 text-emerald-400" />
            <p className="mt-4 text-2xl font-black">All {required} totes scanned</p>
            <p className="mt-1 text-slate-400">This order is ready to go. Mark it delivered once they&apos;re dropped off.</p>
            <button type="button" onClick={onClose} className="mt-6 rounded-xl bg-yellow-400 px-8 py-3 text-lg font-extrabold text-slate-950">
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-black">
              <video ref={video} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-yellow-400/80" />
              {camera === "starting" && (
                <p className="absolute inset-0 flex items-center justify-center gap-2 text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin" /> Starting camera…
                </p>
              )}
              {camera === "blocked" && (
                <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-slate-300">
                  Camera isn&apos;t available. Allow camera access for this site, or type the codes below.
                </p>
              )}
              {flash && (
                <p
                  className={`absolute inset-x-3 bottom-3 rounded-xl px-3 py-2 text-center text-sm font-bold ${flash.ok ? "bg-emerald-500 text-white" : "bg-red-600 text-white"}`}
                  role="status"
                >
                  {flash.text}
                </p>
              )}
            </div>
            <ol className="mx-auto mt-3 w-full max-w-sm list-decimal space-y-0.5 pl-5 text-sm text-slate-300">
              <li>Hold the tote&apos;s QR label inside the yellow square.</li>
              <li>Wait for the beep and the count to go up.</li>
              <li>Next tote. Keep going until {required || "every tote"} are scanned.</li>
            </ol>

            {typing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typed.trim()) submit(typed.trim()).then(() => setTyped(""));
                }}
                className="mx-auto mt-3 flex w-full max-w-sm gap-2"
              >
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value.toUpperCase())}
                  placeholder="Tote ID, e.g. K7PQ-2D9"
                  aria-label="Tote ID"
                  autoCapitalize="characters"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-white outline-none focus:border-yellow-400"
                />
                <button type="submit" className="rounded-lg bg-yellow-400 px-4 font-bold text-slate-950">
                  Add
                </button>
              </form>
            ) : (
              <button type="button" onClick={() => setTyping(true)} className="mx-auto mt-3 flex items-center gap-1.5 text-sm font-semibold text-slate-400 underline">
                <Keyboard className="h-4 w-4" /> Label won&apos;t scan? Type the ID
              </button>
            )}
          </>
        )}

        {count > 0 && (
          <div className="mx-auto mt-4 w-full max-w-sm">
            <p className="mb-1 text-xs font-bold text-slate-400">On this order</p>
            <ul className="max-h-40 divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-800">
              {state!.scanned
                .slice()
                .reverse()
                .map((t, i) => (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="w-8 text-slate-500 tabular-nums">{count - i}</span>
                    <span className="flex-1 font-mono font-bold">{formatToteCode(t.code)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await removeToteFromOrder(bookingId, t.id);
                        if (r.ok) {
                          setState({ required: r.required, scanned: r.scanned });
                          onProgress(r.scanned.length);
                        }
                      }}
                      className="text-xs text-slate-400 underline hover:text-red-300"
                    >
                      Remove
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
