"use client";

// Loading an order: scan the QR label on every tote that goes out, with a
// running 1/20, 2/20… count until the order has all its totes. Checking an
// order in at pickup works the same way, putting each tote back on the shelf.
// Uses the phone's rear camera; decodes with the built-in BarcodeDetector
// where the browser has one (Android Chrome) and jsQR everywhere else
// (iPhone Safari).
//
// Condition photos, with no extra taps: the frame each label was read from is
// kept as the tote's photo going out, and coming back. The scanner frames the
// whole tote, not just the label: a dashed tote outline to fill, and a label
// read from too close (the QR taking up much of the picture) waits for the
// operator to step back before it counts. Each photo is stamped with the date,
// time, tote ID and direction. A check-in photo is compared with the one going
// out (AI) and a tote that looks damaged is flagged right here and on the
// Totes tab.

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { AlertTriangle, CheckCircle2, Keyboard, Loader2, X } from "lucide-react";
import { getCheckIn, getOrderTotes, removeToteFromOrder, saveScanPhoto, scanToteIn, scanToteOut, type CheckIn, type OrderTotes } from "@/app/actions/tote-manager";
import { formatToteCode } from "@/lib/tote-codes";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string; boundingBox?: { width: number } }[]> };

/** The scanner window and the kept photo: landscape 4:3, like a tote's long side. */
const ASPECT = 4 / 3;
/** A label wider than this share of the picture means the tote can't all be in it: step back. */
const MAX_QR_SHARE = 0.1;
/** Still too close after this long on the same tote: take it anyway, never stuck. */
const PATIENCE_MS = 6000;

type Rect = { x: number; y: number; w: number; h: number };

/** The part of the camera frame the 4:3 window shows (object-cover crops the middle). */
function visibleRect(v: HTMLVideoElement): Rect {
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  if (vw / vh > ASPECT) {
    const w = vh * ASPECT;
    return { x: (vw - w) / 2, y: 0, w, h: vh };
  }
  const h = vw / ASPECT;
  return { x: 0, y: (vh - h) / 2, w: vw, h };
}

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

/** What the window shows right now (longest side 1600px): the tote's condition photo, before its stamp. */
function grabFrame(v: HTMLVideoElement | null): HTMLCanvasElement | null {
  if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const r = visibleRect(v);
  const k = Math.min(1, 1600 / Math.max(r.w, r.h));
  const c = document.createElement("canvas");
  c.width = Math.round(r.w * k);
  c.height = Math.round(r.h * k);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return c;
}

/** Burn the date, time, tote ID and direction into the photo; JPEG out. */
function stampFrame(c: HTMLCanvasElement, kind: "out" | "in", code: string, at = new Date()): string | null {
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const bar = Math.max(28, Math.round(c.height * 0.065));
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, c.height - bar, c.width, bar);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${Math.round(bar * 0.5)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  const when = at.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" });
  ctx.fillText(`${kind === "in" ? "CHECKED IN" : "OUT"}  ·  ${formatToteCode(code)}  ·  ${when}`, Math.round(bar * 0.4), c.height - bar / 2);
  try {
    return c.toDataURL("image/jpeg", 0.78);
  } catch {
    return null;
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

type Check = "checking" | "ok" | "damage" | "unclear" | "none";

export default function DispatchScanner({
  mode = "out",
  bookingId,
  customer,
  onClose,
  onProgress,
}: {
  /** out: loading the order · in: checking it back in at pickup */
  mode?: "out" | "in";
  bookingId: string;
  customer: string;
  onClose: () => void;
  onProgress: (scanned: number) => void;
}) {
  const checkIn = mode === "in";
  const [state, setState] = useState<OrderTotes | null>(null);
  const [inState, setInState] = useState<CheckIn | null>(null);
  // Check-in: what the photo check found, per tote (until the server's list catches up)
  const [checks, setChecks] = useState<Record<string, { check: Check; note: string | null }>>({});
  const [camera, setCamera] = useState<"starting" | "on" | "blocked">("starting");
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  // The label was read but from too close to get the whole tote in the photo
  const [tooClose, setTooClose] = useState(false);
  const close = useRef<{ value: string; since: number; at: number }>({ value: "", since: 0, at: 0 });
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const last = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const doneRef = useRef(false);

  // Check-in counts the totes that went out on the order (scanned or not)
  const required = checkIn ? (inState ? inState.back.length + inState.out.length || inState.required : 0) : (state?.required ?? 0);
  const count = checkIn ? (inState?.back.length ?? 0) : (state?.scanned.length ?? 0);
  const loaded = checkIn ? !!inState : !!state;
  const done = loaded && required > 0 && count >= required;
  doneRef.current = done;

  useEffect(() => {
    if (checkIn) getCheckIn(bookingId).then((r) => (r.ok ? setInState(r) : setFlash({ ok: false, text: r.error })));
    else getOrderTotes(bookingId).then((r) => (r.ok ? setState({ required: r.required, scanned: r.scanned }) : setFlash({ ok: false, text: r.error })));
  }, [bookingId, checkIn]);

  /** Keep the frame as the tote's photo; on check-in, show what the photo check finds. */
  const keepPhoto = useCallback(
    (toteId: string, code: string, raw: HTMLCanvasElement | null) => {
      const frame = raw ? stampFrame(raw, checkIn ? "in" : "out", code) : null;
      if (!frame) return;
      if (checkIn) setChecks((c) => ({ ...c, [toteId]: { check: "checking", note: null } }));
      saveScanPhoto({ toteId, bookingId, kind: checkIn ? "in" : "out", image: frame })
        .then((r) => {
          if (!checkIn) return;
          const check: Check = r.ok ? (r.check?.status ?? "none") : "none";
          setChecks((c) => ({ ...c, [toteId]: { check, note: r.ok ? (r.check?.note ?? null) : null } }));
          if (check === "damage") beep(false);
        })
        .catch(() => checkIn && setChecks((c) => ({ ...c, [toteId]: { check: "none", note: null } })));
    },
    [bookingId, checkIn],
  );

  const submit = useCallback(
    async (value: string, seen?: HTMLCanvasElement | null) => {
      if (busy.current || doneRef.current) return;
      const now = Date.now();
      if (value === last.current.value && now - last.current.at < 2500) return;
      last.current = { value, at: now };
      busy.current = true;
      setTooClose(false);
      // The frame the label was read from, before the tote moves out of view
      const frame = seen ?? grabFrame(video.current);
      const fail = { ok: false as const, error: "Something went wrong. Try again." };
      if (checkIn) {
        const r = await scanToteIn(bookingId, value).catch(() => fail);
        busy.current = false;
        if (!r.ok) {
          beep(false);
          setFlash({ ok: false, text: r.error });
          return;
        }
        beep(!r.already);
        setInState(r);
        onProgress(r.back.length);
        setFlash({ ok: true, text: r.already ? `${formatToteCode(r.code)} is already checked in` : `${formatToteCode(r.code)} back on the shelf` });
        if (!r.already) keepPhoto(r.toteId, r.code, frame);
        return;
      }
      const r = await scanToteOut(bookingId, value).catch(() => fail);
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
      if (!r.already && r.toteId) keepPhoto(r.toteId, r.code, frame);
    },
    [bookingId, onProgress, checkIn, keepPhoto],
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
    let pass = 0;

    /** jsQR on part of the frame, scaled to at most maxW wide; the label's width back in camera pixels. */
    const jsqr = (v: HTMLVideoElement, r: Rect, maxW: number) => {
      const k = Math.min(1, maxW / r.w);
      const w = Math.round(r.w * k);
      const h = Math.round(r.h * k);
      canvas.width = w;
      canvas.height = h;
      ctx!.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, w, h);
      const qr = jsQR(ctx!.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
      if (!qr?.data) return null;
      const L = qr.location;
      return { value: qr.data, width: Math.max(dist(L.topLeftCorner, L.topRightCorner), dist(L.bottomLeftCorner, L.bottomRightCorner)) / k };
    };

    /** Count it, or ask the operator to step back so the whole tote is in the photo. */
    const found = (v: HTMLVideoElement, value: string, width: number | null) => {
      const share = width ? width / visibleRect(v).w : 0;
      const now = performance.now();
      const recent = value === last.current.value && Date.now() - last.current.at < 2500;
      if (share > MAX_QR_SHARE && !recent) {
        const c = close.current;
        close.current = { value, since: c.value === value && now - c.at < 1500 ? c.since : now, at: now };
        if (now - close.current.since < PATIENCE_MS) {
          setTooClose(true);
          return;
        }
      }
      submit(value, grabFrame(v));
    };

    const tick = async (t: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth || t - lastTick < 180 || busy.current || doneRef.current) return;
      lastTick = t;
      if (performance.now() - close.current.at > 1500) setTooClose(false);
      try {
        if (detector) {
          const hits = await detector.detect(v);
          if (hits[0]?.rawValue) found(v, hits[0].rawValue, hits[0].boundingBox?.width ?? null);
          return;
        }
        // jsQR: the label is small when the whole tote is in view, so take
        // turns between the whole window and its middle at full resolution.
        const r = visibleRect(v);
        const hit =
          pass++ % 2 === 0
            ? jsqr(v, r, 1280)
            : jsqr(v, { x: r.x + r.w * 0.25, y: r.y + r.h * 0.15, w: r.w * 0.5, h: r.h * 0.7 }, 1000);
        if (hit) found(v, hit.value, hit.width);
      } catch {
        /* keep scanning */
      }
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        // Keep refocusing as the operator steps back (where the camera allows it)
        stream
          .getVideoTracks()[0]
          ?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
          .catch(() => {});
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
          <p className="truncate font-extrabold">{checkIn ? `Check in ${customer}'s totes` : `Load ${customer}'s order`}</p>
          <p className="text-xs text-slate-400">{checkIn ? "Scan every tote that comes back. Each one goes back on the shelf." : "Scan the QR label on every tote that goes out."}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* The ticker */}
      <div className="px-4 pt-4">
        <p className="text-center font-black tabular-nums" style={{ fontSize: "56px", lineHeight: 1 }} aria-live="polite">
          {loaded ? `${count} / ${required}` : "…"}
        </p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-800">
          <div className={`h-full rounded-full transition-all ${done ? "bg-emerald-400" : "bg-yellow-400"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-4 py-4">
        {done ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <CheckCircle2 className="h-20 w-20 text-emerald-400" />
            <p className="mt-4 text-2xl font-black">{checkIn ? `All ${required} totes back` : `All ${required} totes scanned`}</p>
            <p className="mt-1 text-slate-400">
              {checkIn
                ? flaggedCount(inState, checks) > 0
                  ? `${flaggedCount(inState, checks)} may be damaged: check ${flaggedCount(inState, checks) === 1 ? "it" : "them"} below, or on the Totes tab.`
                  : "Every tote is back on the shelf. Mark the order picked up if you haven't."
                : "This order is ready to go. Mark it delivered once they're dropped off."}
            </p>
            <button type="button" onClick={onClose} className="mt-6 rounded-xl bg-yellow-400 px-8 py-3 text-lg font-extrabold text-slate-950">
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="relative mx-auto aspect-[4/3] w-full max-w-lg overflow-hidden rounded-2xl bg-black">
              <video ref={video} playsInline muted className="h-full w-full object-cover" />
              {/* The whole tote goes in the dashed outline, its label in the small box */}
              <div className="pointer-events-none absolute inset-x-[7%] inset-y-[10%] rounded-xl border-2 border-dashed border-yellow-400/80">
                <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap text-[11px] font-bold text-yellow-300 drop-shadow">
                  Whole tote in the outline
                </span>
                <div className="absolute left-1/2 top-[22%] h-[17%] w-[11%] -translate-x-1/2 rounded-md border-2 border-yellow-400" />
              </div>
              {tooClose && !flash && (
                <p className="absolute inset-x-3 top-3 rounded-xl bg-amber-400 px-3 py-2 text-center text-sm font-extrabold text-slate-950" role="status">
                  Step back: get the whole tote in the outline
                </p>
              )}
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
            <ol className="mx-auto mt-3 w-full max-w-lg list-decimal space-y-0.5 pl-5 text-sm text-slate-300">
              <li>Step back until the whole tote fits the dashed outline, its label in the small box.</li>
              <li>Wait for the beep: that picture, stamped with the date and time, is kept as the tote&apos;s condition photo.</li>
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

        {checkIn && inState && inState.back.length > 0 && (
          <div className="mx-auto mt-4 w-full max-w-sm">
            <p className="mb-1 text-xs font-bold text-slate-400">Checked in</p>
            <ul className="max-h-48 divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-800">
              {inState.back
                .slice()
                .reverse()
                .map((t) => {
                  const c = checks[t.id] ?? { check: (t.aiStatus ?? "none") as Check, note: t.aiNote };
                  return (
                    <li key={t.id} className="px-3 py-2 text-sm">
                      <div className="flex items-center gap-3">
                        <span className="flex-1 font-mono font-bold">{formatToteCode(t.code)}</span>
                        {c.check === "checking" ? (
                          <span className="flex items-center gap-1 text-xs text-slate-400">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking photo
                          </span>
                        ) : c.check === "damage" ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5" /> May be damaged
                          </span>
                        ) : c.check === "ok" ? (
                          <span className="text-xs text-emerald-300">Looks fine</span>
                        ) : (
                          <span className="text-xs text-slate-500">On the shelf</span>
                        )}
                      </div>
                      {c.check === "damage" && c.note && <p className="mt-0.5 text-xs text-amber-200/80">{c.note}</p>}
                    </li>
                  );
                })}
            </ul>
            {inState.out.length > 0 && <p className="mt-2 text-xs text-slate-500">Still out: {inState.out.map((t) => formatToteCode(t.code)).join(", ")}</p>}
          </div>
        )}

        {!checkIn && count > 0 && (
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

function flaggedCount(s: CheckIn | null, checks: Record<string, { check: Check }>): number {
  if (!s) return 0;
  return s.back.filter((t) => (checks[t.id]?.check ?? t.aiStatus) === "damage").length;
}
