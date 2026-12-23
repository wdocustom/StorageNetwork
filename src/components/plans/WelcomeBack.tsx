"use client";

// "Your 4×4 rack is still here": shown once per visit to someone who designed
// a rack earlier and came back without its link. The rack is already loaded
// behind it, so closing it is the same as "Keep designing".

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import EmailDesignLink from "@/components/plans/EmailDesignLink";

export default function WelcomeBack({
  title,
  size,
  materials,
  price,
  buying,
  onKeep,
  onBuy,
  onEmail,
}: {
  /** "Your 4×4 rack is still here" */
  title: string;
  size: string;
  /** "$212", once priced */
  materials: string | null;
  price: string;
  buying: boolean;
  onKeep: () => void;
  onBuy: () => void;
  onEmail: (email: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onKeep();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onKeep]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-back"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 text-[#F4F6F9] sm:items-center sm:p-6"
      onClick={(e) => e.target === e.currentTarget && onKeep()}
    >
      <div className="relative max-h-[100dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#2A3D5E] bg-[#15243A] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <button type="button" onClick={onKeep} aria-label="Close" className="absolute right-2 top-2 flex h-12 w-12 items-center justify-center text-[#C3CEDD] hover:text-white">
          <X className="h-6 w-6" aria-hidden />
        </button>
        <p className="text-base text-[#C3CEDD]">Welcome back</p>
        <h2 id="welcome-back" className="mt-0.5 pr-8 text-2xl font-extrabold leading-tight">
          {title}
        </h2>
        <p className="mt-2 text-lg leading-snug text-[#C3CEDD]">
          {size}
          {materials && <span className="block">Materials ≈ {materials} at the hardware store</span>}
        </p>
        <div className="mt-5 grid gap-3">
          <button
            type="button"
            autoFocus
            onClick={onKeep}
            className="min-h-14 rounded-2xl bg-[#FFC42E] px-4 text-xl font-extrabold text-[#0E1A2B] transition hover:bg-[#FFD35C]"
          >
            Keep designing
          </button>
          <button
            type="button"
            onClick={onBuy}
            disabled={buying}
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[#4A6087] px-4 text-lg font-bold transition hover:bg-[#1B2D48] disabled:opacity-60"
          >
            {buying && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
            {buying ? "Opening checkout…" : `Get the plans — ${price}`}
          </button>
        </div>
        <EmailDesignLink onSend={onEmail} label="Email this design to yourself" />
      </div>
    </div>,
    document.body,
  );
}
