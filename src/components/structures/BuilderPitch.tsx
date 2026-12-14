"use client";

// ═══════════════════════════════════════════════════════════════════════════
// "Do you build sheds or coops?" and the lightbox it opens: Storage Network
// for builders in one screen. How it works, what's in it, the price, and the
// way in (/pro/join: an account, then the subscription).
//
//   <BuilderPitch />                 a card, for the homeowner pages
//   <BuilderPitch variant="line" />  one line, for tight spots (the designer)
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Box, CalendarCheck, ClipboardList, Hammer, MapPin, Send, X } from "lucide-react";
import { DESIGNER_ADDON, DESIGNER_STEPS, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";

const FEATURES = [
  { icon: Box, title: "3D designer", text: "Sheds and coops sized live, with framing, code checks and a cut list." },
  { icon: Send, title: "Quotes customers can book", text: "One link with your price. They turn it in 3D and pay your deposit." },
  { icon: ClipboardList, title: "Materials, priced", text: "Every board and sheet on the list, priced at Home Depot." },
  { icon: Hammer, title: "Build guide for your crew", text: "Step by step in 3D, from the floor to the roof." },
  { icon: MapPin, title: "Homeowners near you", text: "People who design on Storage Network send their designs to builders in their area." },
  { icon: CalendarCheck, title: "Jobs, schedule and payouts", text: "Bookings, dates and Stripe deposits in one dashboard." },
];

const intro = dollars(designerIntroPriceCents);
const full = dollars(DESIGNER_ADDON.priceCents);
const { months } = DESIGNER_ADDON.intro;

export default function BuilderPitch({ variant = "card", className = "" }: { variant?: "card" | "line"; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === "card" ? (
        <div className={`flex flex-col gap-4 rounded-2xl border border-yellow-400/30 bg-gradient-to-br from-yellow-400/[0.08] to-transparent p-5 sm:flex-row sm:items-center sm:p-6 ${className}`}>
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
            <Hammer className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold text-white">Do you build sheds or coops?</p>
            <p className="mt-0.5 text-slate-200">Quote in 3D, send one link, and get booked with your deposit.</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex min-h-12 flex-none items-center justify-center gap-1.5 rounded-xl border-2 border-yellow-400 px-5 font-bold text-yellow-300 transition hover:bg-yellow-400 hover:text-slate-950"
          >
            See how it works <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : (
        <p className={`text-sm text-slate-300 ${className}`}>
          Build sheds or coops for a living?{" "}
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="font-semibold text-yellow-300 underline underline-offset-2 hover:text-yellow-200">
            See how builders use this
          </button>
        </p>
      )}
      {open && <PitchDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function PitchDialog({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pitch-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-slate-900 shadow-2xl ring-1 ring-white/10 sm:rounded-3xl"
      >
        <div className="overflow-y-auto overscroll-contain px-5 pb-4 pt-5 sm:px-8 sm:pt-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-yellow-300">Storage Network for builders</p>
              <h2 id="pitch-title" className="mt-1 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                Sell sheds and coops your customer can turn in 3D
              </h2>
            </div>
            <button ref={close} type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-2 text-slate-200">A dashboard made for shed and coop builders. Design it with your customer, send your quote as one link, and get booked with a deposit.</p>

          <h3 className="mt-6 text-sm font-bold uppercase tracking-wider text-slate-400">How it works</h3>
          <ol className="mt-3 grid gap-3 sm:grid-cols-2">
            {DESIGNER_STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3 rounded-2xl bg-slate-950/60 p-3.5">
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-yellow-400 text-sm font-extrabold text-slate-950">{i + 1}</span>
                <span>
                  <b className="block font-bold text-white">{s.title}</b>
                  <span className="mt-0.5 block text-sm text-slate-300">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>

          <h3 className="mt-6 text-sm font-bold uppercase tracking-wider text-slate-400">What you get</h3>
          <ul className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <Icon className="mt-0.5 h-5 w-5 flex-none text-yellow-300" aria-hidden />
                <span>
                  <b className="block text-sm font-bold text-white">{title}</b>
                  <span className="block text-sm text-slate-300">{text}</span>
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-5 text-sm text-slate-400">
            <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className="font-semibold text-yellow-300 underline underline-offset-2">
              See what your customer gets
            </a>{" "}
            · Build tote racks too? Add them from your dashboard anytime.
          </p>
        </div>

        <div className="border-t border-slate-800 bg-slate-950/80 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-white">
              <b className="text-2xl font-extrabold">{intro}</b>
              <span className="text-slate-300">/month for {months} months,</span> <span className="text-slate-300">then {full}. Cancel anytime.</span>
            </p>
            <Link
              href="/pro/join"
              className="inline-flex min-h-12 flex-none items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 text-base font-extrabold text-slate-950 shadow-[0_8px_24px_-8px_rgba(250,204,21,0.7)] transition hover:bg-yellow-300 active:scale-[0.98]"
            >
              Start as a builder <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <p className="mt-2 text-center text-xs text-slate-400 sm:text-right">
            Already a Storage Network installer?{" "}
            <Link href="/dashboard/designer" className="font-semibold text-slate-200 underline underline-offset-2">
              Add it to your dashboard
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
