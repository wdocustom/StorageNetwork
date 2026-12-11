"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Smart Inventory for DIY plan buyers — the pitch
//
//   SmartInventoryCta       one calm card on the plan page / My Builds:
//                           "Built it? Let's get organized." → opens the
//                           explainer. Owners see their racks instead.
//   SmartInventoryShowcase  the explainer itself (also the locked state of
//                           /plans/inventory): a live-looking rack where a
//                           search finds the right tote, then 4 benefits.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, Camera, ChevronRight, Layers, Loader2, Package, QrCode, Search, X } from "lucide-react";

import { getDiyInventory, type DiyInventoryKey } from "@/app/actions/diy-inventory";
import { DIY_INVENTORY, diyInventoryUrl, rememberInventoryReturn } from "@/lib/diy-inventory";
import { formatPlanPrice } from "@/lib/tote-plans";
import { trackPlanEvent } from "@/lib/plan-events";
import { PlanSampleLightbox, PlanSampleThumb } from "@/components/plans/PlanSample";

const PRICE = formatPlanPrice(DIY_INVENTORY.price);

// What's in the totes of the illustrated rack (cols × rows = 4 × 3)
const TOTES = [
  "Xmas lights", "Camping", "Tools", "Baby clothes",
  "Halloween", "Sports", "Paint", "Tax docs",
  "Car care", "Fishing", "Kids toys", "Wrapping",
];
const FOUND = 1; // "Camping"

/** A rack of totes; searching "camping" lights up the right one. */
export function InventoryIllustration({ compact = false, strip = false }: { compact?: boolean; strip?: boolean }) {
  const totes = strip ? TOTES.slice(0, 8) : TOTES;
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 ${compact ? "p-2.5" : strip ? "p-3" : "p-4"}`}>
      <style>{`
        @keyframes sni-type { 0%,12% { width: 0 } 40%,100% { width: 7ch } }
        @keyframes sni-found { 0%,42% { box-shadow: 0 0 0 0 rgba(250,204,21,0); border-color: rgb(51 65 85) } 50%,92% { box-shadow: 0 0 0 3px rgba(250,204,21,.85); border-color: rgb(250 204 21) } 100% { box-shadow: 0 0 0 0 rgba(250,204,21,0) } }
        .sni-type { animation: sni-type 5s steps(7) infinite; }
        .sni-found { animation: sni-found 5s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .sni-type { animation: none; width: 7ch } .sni-found { animation: none; box-shadow: 0 0 0 3px rgba(250,204,21,.85); border-color: rgb(250 204 21) } }
      `}</style>
      {!compact && (
        <div className={`${strip ? "mb-2" : "mb-3"} flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-stone-300`}>
          <Search className="h-4 w-4 shrink-0 text-yellow-400" aria-hidden />
          <span className="sni-type inline-block overflow-hidden whitespace-nowrap align-bottom font-mono">camping</span>
          <span className="ml-auto text-[11px] text-emerald-400">Tote B1 · Garage rack</span>
        </div>
      )}
      <div className="grid grid-cols-4 gap-1.5 rounded-lg border-x-4 border-y-2 border-amber-700/80 bg-amber-900/20 p-1.5">
        {totes.map((t, i) => (
          <div
            key={t}
            className={`flex flex-col overflow-hidden rounded-md border border-slate-700 bg-slate-900 ${i === FOUND ? "sni-found" : ""}`}
          >
            <div className={`${compact ? "h-1" : "h-1.5"} bg-yellow-400/90`} />
            {compact ? (
              // Too small for words: a plain tote with a label strip
              <div className="flex h-4 items-center justify-center">
                <span className="h-0.5 w-3 rounded bg-slate-600" />
              </div>
            ) : (
              <div className={`flex flex-1 items-center justify-center px-1 ${strip ? "py-2" : "py-2.5"}`}>
                <span className="text-center text-[10px] font-semibold leading-tight text-stone-300">{t}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const BENEFITS = [
  { icon: Package, title: "Every tote, on your phone", text: "Tap a tote on your rack to list what's in it. Add a photo of the contents in one tap." },
  { icon: Search, title: "Search, then walk straight to it", text: "Type “camping stove” and the right tote lights up, on whichever rack it's on." },
  { icon: QrCode, title: "QR labels for your racks", text: "Print a label, stick it on the rack, and anyone in the house can scan it to look things up." },
  { icon: Layers, title: "Grows with every rack you build", text: "A 4×4 today, a 4×2 next spring: add each rack as you build it. Everything stays in one place." },
];

/** The explainer: illustration, benefits, price, one button. */
export function SmartInventoryShowcase({
  onBuy,
  buying,
  onLater,
}: {
  onBuy: () => void;
  buying?: boolean;
  onLater?: () => void;
}) {
  const [sample, setSample] = useState(false);
  return (
    <div>
      <p className="text-xs font-black uppercase tracking-widest text-yellow-400">{DIY_INVENTORY.name}</p>
      <h2 className="mt-1 text-2xl font-black leading-tight text-white">Now that you&apos;ve built your rack, let&apos;s get organized.</h2>
      <p className="mt-2 text-sm text-stone-400">{DIY_INVENTORY.tagline}</p>

      <div className="mt-5">
        <InventoryIllustration />
      </div>

      <ul className="mt-5 space-y-4">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10">
              <Icon className="h-5 w-5 text-yellow-400" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-bold text-white">{title}</span>
              <span className="block text-sm text-stone-400">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <p className="mb-1.5 text-xs font-semibold text-stone-300">The real thing, on a phone</p>
        <PlanSampleThumb
          tier="inventory"
          onOpen={() => {
            trackPlanEvent("inventory_info", "sample");
            setSample(true);
          }}
        />
      </div>
      {sample && createPortal(<PlanSampleLightbox tier="inventory" onClose={() => setSample(false)} />, document.body)}

      <div className="rounded-2xl border border-yellow-400/30 bg-yellow-400/5 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold text-stone-200">All your plans, for a single price of {PRICE}. For life.</p>
          <p className="shrink-0 text-3xl font-black text-white">{PRICE}</p>
        </div>
        <button
          type="button"
          onClick={onBuy}
          disabled={buying}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 py-4 text-base font-black text-gray-950 shadow-lg shadow-yellow-500/20 transition hover:from-amber-300 hover:to-yellow-400 disabled:opacity-60"
        >
          {buying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" aria-hidden />}
          {buying ? "Opening checkout…" : `Get organized — ${PRICE}`}
        </button>
        <p className="mt-2 text-center text-[11px] text-stone-500">No subscription · works on any phone · share it with your household</p>
      </div>
      {onLater && (
        <button type="button" onClick={onLater} className="mt-3 w-full text-center text-xs font-semibold text-stone-500 hover:text-stone-300">
          Maybe later
        </button>
      )}
    </div>
  );
}

/** Bottom sheet with the explainer; "buy" goes to the inventory hub, which opens checkout. */
function ShowcaseSheet({ hubUrl, onClose }: { hubUrl: string; onClose: () => void }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Smart Inventory"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-700 bg-slate-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-lg p-2 text-stone-500 hover:bg-slate-800 hover:text-stone-300"
        >
          <X className="h-5 w-5" />
        </button>
        <SmartInventoryShowcase
          onBuy={() => {
            trackPlanEvent("inventory_buy_tap", "sheet");
            rememberInventoryReturn(window.location.pathname.startsWith("/plans/library") ? "My Plans" : "Build plan");
            window.location.href = `${hubUrl}&buy=1`;
          }}
          onLater={onClose}
        />
      </div>
    </div>,
    document.body,
  );
}

/**
 * The plan page / My Builds card. Buyers without the add-on see a calm
 * teaser that opens the explainer; owners see their inventory at a glance.
 */
export function SmartInventoryCta({
  inventoryKey,
  placement,
  preview = false,
  customerView = false,
}: {
  /** A plan link, or { account: true } for a signed-in admin / Pro */
  inventoryKey: DiyInventoryKey;
  placement: "plan" | "library";
  /** Admin: show the card buyers see, with your own inventory linked below */
  preview?: boolean;
  /** Admin in customer view: the buyers' card only, without the admin note */
  customerView?: boolean;
}) {
  const hubUrl = diyInventoryUrl(inventoryKey);
  const keyId = JSON.stringify(inventoryKey);
  const [state, setState] = useState<{ hasAccess: boolean; included: boolean; racks: number; items: number } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    getDiyInventory(JSON.parse(keyId) as DiyInventoryKey)
      .then((r) => {
        if (r.ok) {
          setState({
            hasAccess: r.hasAccess,
            included: r.included === true,
            racks: r.racks.length,
            items: r.racks.reduce((s, x) => s + x.items, 0),
          });
        }
      })
      .catch(() => {});
  }, [keyId]);

  if (!state) return null;

  if (state.hasAccess) {
    const owner = (
      <Link
        href={hubUrl}
        onClick={() => rememberInventoryReturn(placement === "plan" ? "Build plan" : "My Plans")}
        className="flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 transition hover:border-yellow-400/50"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10">
          <Package className="h-5 w-5 text-yellow-400" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">My Inventory</span>
          <span className="block text-xs text-stone-400">
            {state.racks === 0
              ? "Add the rack you built and start filling your totes."
              : `${state.racks} rack${state.racks === 1 ? "" : "s"} · ${state.items} item${state.items === 1 ? "" : "s"} cataloged`}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-stone-500" />
      </Link>
    );
    if (!state.included || !preview) return owner;
    // Admin: it's included, so show the card buyers see, with yours linked.
    return (
      <div>
        <SmartInventoryTeaser onOpen={() => setOpen(true)} />
        {!customerView && (
          <Link
            href={hubUrl}
            onClick={() => rememberInventoryReturn(placement === "plan" ? "Build plan" : "My Plans")}
            className="mt-2 block text-center text-xs font-semibold text-stone-500 hover:text-yellow-300"
          >
            Buyers see this card. Yours is included: open My Inventory
          </Link>
        )}
        {open && <ShowcaseSheet hubUrl={hubUrl} onClose={() => setOpen(false)} />}
      </div>
    );
  }

  return (
    <>
      <SmartInventoryTeaser
        onOpen={() => {
          trackPlanEvent("inventory_info", placement);
          setOpen(true);
        }}
      />
      {open && <ShowcaseSheet hubUrl={hubUrl} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The upsell card: the search finding a tote, the payoff, the price. Opens the explainer. */
export function SmartInventoryTeaser({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative block w-full overflow-hidden rounded-2xl border border-yellow-400/30 bg-gradient-to-b from-slate-900 to-slate-950 p-4 text-left transition hover:border-yellow-400/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 sm:flex sm:items-center sm:gap-5 sm:p-5"
    >
      <div className="sm:w-72 sm:shrink-0">
        <InventoryIllustration strip />
      </div>
      <div className="mt-4 min-w-0 flex-1 sm:mt-0">
        <p className="text-xl font-black leading-tight text-white">Find anything in seconds.</p>
        <p className="mt-1 text-sm text-stone-400">
          List what&apos;s in each tote once. Then search &ldquo;camping&rdquo; and your phone points to the exact one.
        </p>
        <div className="mt-3.5 flex items-center gap-3">
          <span className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-4 text-sm font-black text-gray-950 shadow-lg shadow-yellow-500/20 transition group-hover:from-amber-300 group-hover:to-yellow-400 sm:flex-none">
            <Search className="h-4 w-4" aria-hidden />
            See how it works
          </span>
          <span className="shrink-0 text-right leading-tight">
            <span className="block text-lg font-black text-white">{PRICE}</span>
            <span className="block text-[11px] text-stone-500">once, for life</span>
          </span>
        </div>
      </div>
    </button>
  );
}
