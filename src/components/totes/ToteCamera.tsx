"use client";

// The customer's scanner: point the phone at a tote's QR label and it opens.
// Reads with the browser's own detector where there is one (Android) and
// jsQR elsewhere (iPhone). No camera, or a scuffed label: type the ID printed
// on it. (The business's own scanner, with condition photos, is
// DispatchScanner.)

import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Loader2, X } from "lucide-react";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** onScan: opens the tote and closes this, or says why it can't */
export default function ToteCamera({ onScan, onClose }: { onScan: (scanned: string) => Promise<string | null>; onClose: () => void }) {
  const [camera, setCamera] = useState<"starting" | "on" | "blocked">("starting");
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const last = useRef({ value: "", at: 0 });
  const scan = useRef(onScan);
  scan.current = onScan;
  const close = useRef(onClose);
  close.current = onClose;

  const read = useCallback(async (value: string) => {
    // The same label, still in view after a no: wait until they've moved on
    const again = value === last.current.value && Date.now() - last.current.at < 4000;
    if (again) last.current.at = Date.now();
    if (busy.current || again) return;
    busy.current = true;
    setOpening(true);
    setError("");
    navigator.vibrate?.(60);
    const no = await scan.current(value).catch(() => "That didn't work. Try again.");
    last.current = { value, at: Date.now() };
    busy.current = false;
    setOpening(false);
    if (no) setError(no);
  }, []);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", key);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setCamera("on");
      } catch {
        if (!stopped) {
          setCamera("blocked");
          setTyping(true);
        }
        return;
      }
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      let detector: Detector | null = null;
      try {
        detector = BD ? new BD({ formats: ["qr_code"] }) : null;
      } catch {
        /* no QR support: jsQR below */
      }
      const { default: jsQR } = await import("jsqr");
      const tick = async () => {
        if (stopped) return;
        const v = video.current;
        if (v && v.readyState >= 2 && v.videoWidth && !busy.current) {
          try {
            let value: string | undefined;
            if (detector) value = (await detector.detect(v))[0]?.rawValue;
            else if (ctx) {
              const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight));
              canvas.width = Math.round(v.videoWidth * k);
              canvas.height = Math.round(v.videoHeight * k);
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              value = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data;
            }
            if (value && !stopped) await read(value);
          } catch {
            detector = null; // this browser's detector doesn't work: read with jsQR
          }
        }
        timer = setTimeout(tick, 180);
      };
      tick();
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [read]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0B1420] text-white" role="dialog" aria-modal="true" aria-label="Scan a tote">
      <div className="flex items-center justify-between px-4 pt-4">
        <p className="text-xl font-extrabold">Scan a tote</p>
        <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
          <X className="h-6 w-6" aria-hidden />
        </button>
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-8 pt-4">
        <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-black">
          <video ref={video} playsInline muted className="h-full w-full object-cover" />
          {camera === "on" && (
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
              <path d="M22 34 V26 a4 4 0 0 1 4 -4 H34 M66 22 H74 a4 4 0 0 1 4 4 V34 M78 66 V74 a4 4 0 0 1 -4 4 H66 M34 78 H26 a4 4 0 0 1 -4 -4 V66" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
          {(camera === "starting" || opening) && (
            <p className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 text-lg font-bold" role="status">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> {opening ? "Opening your tote" : "Starting your camera"}
            </p>
          )}
          {camera === "blocked" && (
            <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-lg">
              We can&apos;t use the camera here. Allow it in your browser&apos;s settings, or type the ID printed on the label.
            </p>
          )}
        </div>
        {error ? (
          <p className="mt-4 rounded-2xl bg-white p-4 text-center font-bold text-red-700" role="alert">
            {error}
          </p>
        ) : (
          camera !== "blocked" && <p className="mt-4 text-center text-lg">Point your phone at the QR code on the tote.</p>
        )}
        {typing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              last.current = { value: "", at: 0 };
              if (typed.trim()) read(typed.trim());
            }}
            className="mt-4 flex gap-2"
          >
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value.toUpperCase())}
              placeholder="K7PQ-2D9"
              aria-label="Tote ID"
              autoCapitalize="characters"
              autoComplete="off"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/40 bg-white px-4 text-lg font-bold text-[#0E1A2B] outline-none placeholder:font-normal placeholder:text-[#66758A] focus:ring-4 focus:ring-white/40"
            />
            <button type="submit" disabled={opening} className="min-h-12 rounded-xl bg-white px-5 font-extrabold text-[#0E1A2B] disabled:opacity-60">
              Open
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setTyping(true)} className="mx-auto mt-2 flex min-h-12 items-center gap-2 font-bold underline underline-offset-4">
            <Keyboard className="h-5 w-5" aria-hidden /> Won&apos;t scan? Type the ID on the label
          </button>
        )}
      </div>
    </div>
  );
}
