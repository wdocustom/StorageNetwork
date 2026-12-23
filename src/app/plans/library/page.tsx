"use client";

// ═══════════════════════════════════════════════════════════════════════════
// MY BUILDS — every plan and guide a customer has bought, in one place
//
//   /plans/library?token=<any of their access tokens>
//
// Any purchase link works: tote racks, the jig, the chair, a $29 shed or
// coop design, a Custom Builder plan. Reached from the build page header,
// the 3D guide's Home button, the jig page, a design's page and purchase
// emails. Each item opens with its own access link. With no link, the
// page offers to email the buyer their links again.
// ═══════════════════════════════════════════════════════════════════════════

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import BuyerNextSteps from "@/components/plans/BuyerNextSteps";
import { trackPlanEvent } from "@/lib/plan-events";
import DeviceVerify from "@/components/plans/DeviceVerify";
import { SmartInventoryCta } from "@/components/plans/SmartInventory";
import Link from "next/link";
import { BuildForALiving } from "@/components/plans/AllAccessOffer";
import { AlertCircle, Armchair, Bird, Box, ChevronRight, Home, LayoutGrid, Loader2, Mail, Plus, Wrench } from "lucide-react";
import { listMyPlans, type LibraryItem, type LibraryResult } from "@/app/actions/plan-library";
import { CONTACT_EMAIL } from "@/lib/plan-library";
import { ResendLinkPanel } from "@/components/plans/PlansStorefront";
import { formatPlanPrice } from "@/lib/tote-plans";

const ICONS: Record<LibraryItem["kind"], typeof Box> = { tote: Box, jig: Wrench, chair: Armchair, shed: Home, coop: Bird, custom: LayoutGrid };

function ItemCard({ item }: { item: LibraryItem }) {
  const Icon = ICONS[item.kind];
  const date = new Date(item.purchasedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return (
    <Link
      href={item.href}
      className="group flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 transition hover:border-yellow-400/40"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10">
        <Icon className="h-5 w-5 text-yellow-400" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-bold text-white">{item.title}</p>
          {item.badge && (
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-stone-300">{item.badge}</span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-stone-500">{item.subtitle}</p>
        <p className="mt-0.5 text-[10px] text-stone-600">Purchased {date}</p>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-stone-600 transition group-hover:text-yellow-400" />
    </Link>
  );
}

function LibraryInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [result, setResult] = useState<LibraryResult | null>(null);

  useEffect(() => {
    if (!token) return;
    listMyPlans(token).then(setResult);
  }, [token]);

  if (token && result && !result.ok && result.verify) {
    return (
      <DeviceVerify
        token={token}
        emailHint={result.verify.emailHint}
        onVerified={() => {
          setResult(null);
          listMyPlans(token).then(setResult);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900 px-4 py-4">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <a href="/plans">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={36} height={36} className="rounded" />
          </a>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-bold text-white">My Builds</h1>
            <p className="truncate text-[10px] text-stone-500">
              {result?.ok ? `Plans and guides for ${result.emailHint}` : "Your plans and guides"}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-8">
        {!token ? (
          <>
            <p className="text-sm text-stone-300">
              Open My Builds from the link in any purchase email. No email to hand? Enter the address you bought with and
              we&apos;ll send your links again.
            </p>
            <ResendLinkPanel />
          </>
        ) : !result ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
          </div>
        ) : !result.ok ? (
          <div className="rounded-2xl border border-red-500/20 bg-slate-900 p-6 text-center">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-400" />
            <p className="mb-4 text-sm text-stone-400">{result.error}</p>
            <p className="text-xs text-stone-500">
              Lost your email?{" "}
              <a href="/plans/library" className="text-yellow-400 underline">Get your links again</a>.
            </p>
          </div>
        ) : (
          <>
            {result.buildAnotherHref && (
              <Link
                href={result.buildAnotherHref}
                className="flex items-center gap-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 transition hover:border-emerald-400"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10">
                  <Plus className="h-5 w-5 text-emerald-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-white">Build another plan — included</p>
                  <p className="text-xs text-stone-400">
                    All-Access covers every tote organizer you design. New size, new plan, free.
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-emerald-400" />
              </Link>
            )}

            {result.items.length === 0 ? (
              <p className="py-10 text-center text-sm text-stone-500">No plans yet.</p>
            ) : (
              result.items.map((item) => <ItemCard key={item.href} item={item} />)
            )}

            {/* Smart Inventory: the $5 lifetime add-on, or their racks if they own it */}
            {token && result.items.some((i) => i.kind === "tote") && <SmartInventoryCta inventoryKey={{ token }} placement="library" />}

            {result.jigOffer && (
              <Link
                href={result.jigOffer.href}
                onClick={() => trackPlanEvent("buyer_next_click", "jig")}
                className="flex items-center gap-4 rounded-2xl border border-dashed border-emerald-500/40 bg-emerald-500/5 p-4 transition hover:border-emerald-400"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10">
                  <Wrench className="h-5 w-5 text-emerald-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white">Build a ladder jig first?</p>
                  <p className="text-xs text-stone-400">
                    Every ladder frame square and identical — {formatPlanPrice(result.jigOffer.price)} for plan owners.
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-emerald-400" />
              </Link>
            )}

            {result.buildAnotherHref && <BuyerNextSteps mini={result.miniOffer} />}

            {/* Tote plan owners: the next build is often a coop or shed. One card
                to the plans hub (no utm_ tags: /plans with those opens the tote designer). */}
            {result.buildAnotherHref && !result.designAnotherHref && (
              <Link
                href="/plans?from=library"
                className="flex items-center gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 transition hover:border-yellow-400/50"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10">
                  <Home className="h-5 w-5 text-yellow-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white">Building a coop or shed next?</p>
                  <p className="text-xs text-stone-400">Design it free in 3D. Pay only for the plans you build.</p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-yellow-400" />
              </Link>
            )}

            {result.designAnotherHref && (
              <Link
                href={result.designAnotherHref}
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800 py-3 text-xs font-semibold text-stone-400 transition hover:border-slate-700 hover:text-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Design another shed or coop
              </Link>
            )}

            {!result.buildAnotherHref && (
              <Link
                href="/plans"
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800 py-3 text-xs font-semibold text-stone-400 transition hover:border-slate-700 hover:text-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Plans for another build
              </Link>
            )}

            {result.buildAnotherHref && <BuildForALiving />}
          </>
        )}

        <div className="border-t border-slate-800 pt-6 text-center">
          <p className="mb-2 text-xs text-stone-500">Questions about your build?</p>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Question about my build plans")}`}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300"
          >
            <Mail className="h-3.5 w-3.5" />
            {CONTACT_EMAIL}
          </a>
        </div>
      </main>
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950">
          <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
        </div>
      }
    >
      <LibraryInner />
    </Suspense>
  );
}
