"use client";

import { useEffect, useState } from "react";
import { Box, Check, Crown, FolderOpen, Loader2, Rotate3d } from "lucide-react";
import { useCustomerView } from "@/lib/customer-view";
import { getInstallerDiyPlans, type InstallerDiyProduct, type InstallerDiyResult } from "@/app/actions/installer-diy-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Guides → DIY tote rack plans
//
// The lifetime "any size" plans from the public store, for installers: what
// they own opens the designer with every plan included (PDF + 3D guide);
// what they don't, they can buy here with their account email.
// ═══════════════════════════════════════════════════════════════════════════

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function ProductRow({ p, included, asOwner = false }: { p: InstallerDiyProduct; included: boolean; asOwner?: boolean }) {
  const unlocked = p.owned || included;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-700/60 bg-slate-950/40 p-3">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${unlocked ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-slate-800 text-slate-400"}`}>
        <Box className={p.id === "mini" ? "h-4 w-4" : "h-6 w-6"} aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-white">{p.name}</p>
        <p className="truncate text-xs text-slate-400">
          {p.owned || (included && asOwner) ? (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Check className="h-3 w-3" aria-hidden />
              Owned{p.plans > 1 ? ` · ${p.plans} plans made` : ""}
            </span>
          ) : included ? (
            <span className="text-emerald-300">Included</span>
          ) : (
            p.tagline
          )}
        </p>
      </div>
      <a
        href={p.designHref}
        className={`shrink-0 rounded-lg px-3.5 py-2.5 text-sm font-extrabold transition ${
          unlocked ? "bg-[#FFC42E] text-[#0E1A2B] hover:bg-[#ffd25e]" : "border border-[#FFC42E]/60 text-[#FFC42E] hover:bg-[#FFC42E]/10"
        }`}
      >
        {unlocked ? "Design" : `Get it · ${dollars(p.price)}`}
      </a>
    </div>
  );
}

export default function DiyTotePlans() {
  const [res, setRes] = useState<InstallerDiyResult | null>(null);
  useEffect(() => {
    getInstallerDiyPlans()
      .then(setRes)
      .catch(() => setRes({ ok: false, error: "We couldn't load your plans. Please refresh." }));
  }, []);
  return <DiyTotePlansView res={res} />;
}

export function DiyTotePlansView({ res }: { res: InstallerDiyResult | null }) {
  // Admin "customer view": read like an owner's card, without "Admin access" (see lib/customer-view)
  const [customerView, setCustomerView] = useCustomerView();
  const asCustomer = customerView && !!res && res.ok && res.includedWith === "admin";
  return (
    <section id="diy-plans" className="scroll-mt-4 overflow-hidden rounded-2xl border border-[#FFC42E]/25 bg-[#0E1A2B]">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white">DIY tote rack plans</h2>
            <p className="mt-0.5 text-sm text-slate-300">Any size, unlimited plans. Each with a PDF and a 3D build guide.</p>
          </div>
          <Rotate3d className="h-7 w-7 shrink-0 text-[#FFC42E]" aria-hidden />
        </div>

        {!res ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-[#FFC42E]" />
          </div>
        ) : !res.ok ? (
          <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2.5 text-xs text-red-300">{res.error}</p>
        ) : (
          <>
            {res.includedWith && !asCustomer && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Crown className="h-3.5 w-3.5" aria-hidden />
                {res.includedWith === "admin" ? "Admin access: every plan is included." : "Included with Pro: every plan is free."}
                {res.includedWith === "admin" && (
                  <button
                    type="button"
                    onClick={() => setCustomerView(true)}
                    className="font-semibold text-slate-400 underline hover:text-slate-200"
                  >
                    View as a customer
                  </button>
                )}
              </p>
            )}
            {asCustomer && (
              <p className="mt-3 text-xs text-slate-400">
                Customer view.{" "}
                <button type="button" onClick={() => setCustomerView(false)} className="font-semibold text-[#FFC42E] underline hover:text-[#ffd25e]">
                  Back to admin view
                </button>
              </p>
            )}
            <div className="mt-3 space-y-2">
              {res.products.map((p) => (
                <ProductRow key={p.id} p={p} included={!!res.includedWith} asOwner={asCustomer} />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span className="min-w-0 truncate">{res.libraryHref ? "Plans bought with" : "Checkout uses"} {res.email}</span>
              {res.libraryHref && (
                <a href={res.libraryHref} className="inline-flex items-center gap-1 font-bold text-[#FFC42E] hover:underline">
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden />
                  My plans
                </a>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
