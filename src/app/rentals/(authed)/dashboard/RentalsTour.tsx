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
    body: "Customers book here. Until you go live it's a draft: only people with your preview link can see it. After that, share your link and QR code, and print flyers from the branding kit.",
  },
  {
    target: "golive",
    title: "Go live when you're ready",
    body: "Finish the setup list, then press Go live. Your site opens to the public right away, and you can take it offline any time.",
  },
  {
    target: "tiles",
    title: "Run everything from here",
    body: "Bookings and Sales show what's waiting on you: requests, stops and people to call. Totes and Pricing sit just below. Tap a tile to open it; Home brings you back.",
  },
  {
    target: "settings",
    title: "Your schedule and account",
    body: "Block out days off, set your service area, billing, payments and rental agreement in Settings.",
  },
  {
    target: "blueprint",
    title: "Grow with the Blueprint",
    body: "Your step-by-step playbook, from the first 30 totes to a full warehouse. Check off each level and climb the ranks.",
  },
  {
    target: "launchcall",
    title: "Want a hand launching?",
    body: "Book a 15-minute Google Meet with the owner of Storage Network. We'll set up your site with you and get you ready for your first booking.",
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

  // Find the target, bring it into view, and keep the spotlight on it.
  // The spotlight is re-measured every frame while the tour is open, not
  // only on scroll/resize: content that loads above the target (city pages,
  // scan counts, a phone's toolbar collapsing) moves it without either
  // event firing, which left the highlight sitting below the button.
  useLayoutEffect(() => {
    if (!open) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A target near the end of a short page can't scroll above the note
    // card: give the page room below while the tour is open.
    const body = document.body;
    const padBefore = body.style.paddingBottom;
    body.style.paddingBottom = `${Math.round(window.innerHeight * 0.6)}px`;
    if (el) {
      // Phones: the note covers the bottom of the screen, so put the target
      // in the space above it. Wider screens: center it.
      const r = el.getBoundingClientRect();
      const phoneNow = window.innerWidth < 640;
      const noteH = phoneNow ? (cardRef.current?.offsetHeight ?? 230) + 24 : 0;
      const room = window.innerHeight - noteH;
      const offset = phoneNow ? Math.max(16, (room - r.height) / 2) : Math.max(16, (window.innerHeight - r.height) / 2);
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top - offset), behavior: reduce ? "auto" : "smooth" });
    }
    let last = "";
    let frame = 0;
    const measure = () => {
      const w = window.innerWidth;
      const r = el?.getBoundingClientRect();
      const key = r ? `${w}|${r.top}|${r.left}|${r.width}|${r.height}` : `${w}|none`;
      if (key !== last) {
        last = key;
        setVw(w);
        setRect(r ? { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 } : null);
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => {
      cancelAnimationFrame(frame);
      body.style.paddingBottom = padBefore;
    };
  }, [open, step.target]);

  useEffect(() => {
    if (open) cardRef.current?.focus({ preventScroll: true });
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
          className="pointer-events-none absolute rounded-2xl"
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
