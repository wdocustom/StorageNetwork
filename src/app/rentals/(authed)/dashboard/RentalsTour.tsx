"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";

// A first-visit walkthrough of the rental dashboard: a spotlight moves over
// the parts that matter, with a short note for each. Targets are elements
// marked data-tour="…" in RentalsDashboard; a missing one shows its note
// centered instead.

export const TOUR_SEEN_KEY = "sn-rentals-tour-v1";

export function tourSeen(): boolean {
  try {
    return window.localStorage.getItem(TOUR_SEEN_KEY) === "1";
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(TOUR_SEEN_KEY, "1");
  } catch {
    /* blocked */
  }
}

type Step = { target: string; title: string; body: string };

const STEPS: Step[] = [
  {
    target: "site",
    title: "This is your booking site",
    body: "Customers book here. Copy the link, show the QR code, or print flyers from the branding kit. Only you can see it until you go live.",
  },
  {
    target: "city",
    title: "Get found in every town you cover",
    body: "Each town in your service area has a tote rental page that sends customers to you. Set your service area to fill this in.",
  },
  {
    target: "billing",
    title: "Choose how you pay",
    body: "A monthly plan, or no monthly fee and 10% of each booking. Pick one and your site can go live.",
  },
  {
    target: "golive",
    title: "Go live when you're ready",
    body: "Tick off the checklist, then press Go live. Your site opens to the public right away, and you can take it offline any time.",
  },
  {
    target: "tabs",
    title: "Run everything from here",
    body: "New requests land in Bookings. Set prices in Packages, track totes in Totes, see what customers say in Reviews, take realtor gift deliveries in Gifts, and set your area and payments in Business.",
  },
  {
    target: "tour",
    title: "You're all set",
    body: "Replay this tour any time from here.",
  },
];

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;

export default function RentalsTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vw, setVw] = useState(1024);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  const close = useCallback(() => {
    markSeen();
    setI(0);
    onClose();
  }, [onClose]);

  // Find the target, bring it into view, and keep the spotlight on it
  useLayoutEffect(() => {
    if (!open) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    const measure = () => {
      setVw(window.innerWidth);
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
    };
    measure();
    let frame = 0;
    const onMove = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, step.target]);

  useEffect(() => {
    if (open) cardRef.current?.focus();
  }, [open, i]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, STEPS.length - 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;

  // Phones: the note sits at the bottom of the screen. Wider: beside the spotlight.
  const phone = vw < 640;
  const CARD_W = 340;
  let cardStyle: React.CSSProperties;
  if (phone || !rect) {
    cardStyle = phone ? { left: 12, right: 12, bottom: 12 } : { left: "50%", top: "50%", width: CARD_W, transform: "translate(-50%,-50%)" };
  } else {
    const below = rect.top + rect.height + 12;
    const fitsBelow = below + 220 < window.innerHeight;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - CARD_W - 12);
    cardStyle = fitsBelow ? { top: below, left, width: CARD_W } : { top: Math.max(12, rect.top - 12), left, width: CARD_W, transform: "translateY(-100%)" };
  }

  return (
    <div className="fixed inset-0 z-[100]" aria-hidden={false}>
      {/* Clicks outside the note do nothing: the tour ends only on purpose */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-2xl motion-safe:transition-all motion-safe:duration-300"
          style={{ ...rect, outline: "2px solid #facc15", boxShadow: "0 0 0 9999px rgba(2,6,23,0.74)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-slate-950/75" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className="absolute rounded-2xl bg-white p-5 text-slate-900 shadow-2xl outline-none"
        style={cardStyle}
      >
        <div className="flex items-start gap-3">
          <p className="text-xs font-bold text-slate-500">
            {i + 1} of {STEPS.length}
          </p>
          <button type="button" onClick={close} className="-m-2 ml-auto rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Close tour">
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 id="tour-title" className="mt-1 text-lg font-extrabold leading-snug">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-1.5 text-[15px] leading-relaxed text-slate-600">
          {step.body}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <div className="mr-auto flex gap-1" aria-hidden>
            {STEPS.map((_, n) => (
              <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? "w-5 bg-slate-900" : "w-1.5 bg-slate-300"}`} />
            ))}
          </div>
          {i > 0 && (
            <button type="button" onClick={() => setI(i - 1)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? close() : setI(i + 1))}
            className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {last ? "Done" : i === 0 ? "Show me around" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
