"use client";

// ═══════════════════════════════════════════════════════════════════════════
// MY BUILD — a customer's home for a purchased tote organizer plan
//
//   /plans/build?session_id=…   first visit from Stripe (verified server-side)
//   /plans/build?token=…        permanent link from the purchase email
//     &guide=1                  from the PDF's back page — opens the 3D guide
//     &upgrade=1                old PDFs' "upgrade" link — opens the guide too
//   /plans/build?access=pro&design=…   Pro installers / admins
//
// Delivers both products:
//   • Printable PDF — every step of every module type rendered offscreen,
//     then jsPDF
//   • Interactive 3D Build Guide — module by module, with a live map of the
//     system
// …and, for buyers, "Build another plan": All-Access covers every tote
// organizer they design, so it opens the designer in "included" mode.
// ═══════════════════════════════════════════════════════════════════════════

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  AlertCircle,
  Check,
  Crown,
  ChevronRight,
  Download,
  ExternalLink,
  Home,
  Mail,
  FileText,
  Loader2,
  Lock,
  Play,
  Plus,
  Infinity as InfinityIcon,
  ShoppingCart,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { BuildForALiving } from "@/components/plans/AllAccessOffer";
import SaveToHomeScreen from "@/components/plans/SaveToHomeScreen";
import { SmartInventoryCta } from "@/components/plans/SmartInventory";
import { metaTrack } from "@/lib/meta-pixel";
import { META_PLAN_NAMES, purchaseEventId } from "@/lib/meta-events";
import { forgetPromo, readOffer, readPromo } from "@/lib/plan-offer";
import { LADDER_JIG_OWNER_PRICE } from "@/lib/ladder-jig";
import {
  openTotePlan,
  type OpenTotePlanInput,
  type OpenTotePlanResult,
} from "@/app/actions/tote-plan-access";
import { isMiniDesign,
  encodeTotePlanDesign,
  TOTE_PLAN_ALL_ACCESS,
  TOTE_PLAN_FRIDAY,
  totePlanOfferPrice,
  designFromSearchParams,
  formatPlanPrice,
  planSnapshotKey,
} from "@/lib/tote-plans";
import type { AssemblyStepSnapshot } from "@/components/visualizer/AssemblyGuide";
import type { PlanModuleTypeBuild } from "@/app/actions/generate-plan";
import SystemMap from "@/components/plans/SystemMap";
import { CONTACT_EMAIL, libraryHref } from "@/lib/plan-library";
import { AFFILIATE_DISCLOSURE } from "@/lib/plan-product-links";
import { HOME_DEPOT_NOTE, homeDepotLink } from "@/lib/home-depot-links";
import BuyerNextSteps from "@/components/plans/BuyerNextSteps";
import { trackPlanEvent } from "@/lib/plan-events";
import DeviceVerify from "@/components/plans/DeviceVerify";
import PlanReviewCard from "@/components/plans/PlanReviewCard";
import UnitsToggle from "@/components/plans/UnitsToggle";
import { currentUnits, useMeasure } from "@/lib/measure-units";
import { trackPlanActivity } from "@/lib/plan-activity";
import { loadCoverLogo } from "@/lib/pdf-logo";
import type { GuideActivity } from "@/components/plans/ModularBuildGuide";
import { useCustomerView } from "@/lib/customer-view";
import PlanHelpChat from "@/components/plans/PlanHelpChat";

const ModularBuildGuide = dynamic(() => import("@/components/plans/ModularBuildGuide"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950">
      <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
    </div>
  ),
});

const AssemblyStepSnapshots = dynamic(
  () => import("@/components/visualizer/AssemblyGuide").then((m) => m.AssemblyStepSnapshots),
  { ssr: false },
);

type Ready = Extract<OpenTotePlanResult, { ok: true }>;

// ── Renders every step of every module type, one type at a time ─────────

function PlanSnapshots({
  types,
  onProgress,
  onComplete,
}: {
  types: PlanModuleTypeBuild[];
  onProgress: (done: number) => void;
  onComplete: (snapshots: Record<string, string>) => void;
}) {
  const [typeIndex, setTypeIndex] = useState(0);
  const collected = useRef<Record<string, string>>({});
  const doneBefore = useRef(0);
  const type = types[typeIndex];

  const handleProgress = useCallback(
    (done: number) => onProgress(doneBefore.current + done),
    [onProgress],
  );
  const handleComplete = useCallback(
    (shots: AssemblyStepSnapshot[]) => {
      for (const s of shots) collected.current[planSnapshotKey(type.letter, s.stepId)] = s.imageDataUrl;
      doneBefore.current += shots.length;
      if (typeIndex + 1 < types.length) setTypeIndex(typeIndex + 1);
      else onComplete(collected.current);
    },
    [type, typeIndex, types.length, onComplete],
  );

  if (!type?.guide) return null;
  return (
    <AssemblyStepSnapshots
      key={type.letter}
      scene={type.guide}
      onProgress={handleProgress}
      onComplete={handleComplete}
    />
  );
}

// ── PDF card ─────────────────────────────────────────────────────────────

type PdfState =
  | { phase: "idle" }
  | { phase: "rendering"; done: number }
  | { phase: "writing" }
  | { phase: "done" }
  | { phase: "error" };

function PdfCard({ data }: { data: Ready }) {
  const [state, setState] = useState<PdfState>({ phase: "idle" });
  const snapshotsRef = useRef<Record<string, string> | null>(null);
  const startedAt = useRef(0);
  const totalRenders = data.plan.moduleTypes.reduce((s, t) => s + t.steps.length, 0);

  const writePdf = useCallback(
    async (snapshots: Record<string, string>) => {
      setState({ phase: "writing" });
      try {
        const [{ downloadDIYPDF }, logoDataUrl] = await Promise.all([
          import("@/lib/diy-pdf-generator"),
          loadCoverLogo(),
        ]);
        const origin = window.location.origin;
        const links = data.token
          ? {
              guideUrl: `${origin}/plans/build?token=${data.token}&guide=1`,
              buildAnotherUrl: `${origin}/plans?member=${data.token}`,
              libraryUrl: `${origin}${libraryHref(data.token)}`,
              ...(data.jig ? { jigUrl: `${origin}${data.jig.href}`, jigOwned: data.jig.owned } : {}),
            }
          : undefined;
        downloadDIYPDF({
          plan: data.plan,
          snapshots,
          licensedTo: data.license ? `Licensed to ${data.license.email} · Order ${data.license.order}` : undefined,
          designedFor: data.firstName,
          logoDataUrl,
          links,
          units: currentUnits(),
        });
        setState({ phase: "done" });
        trackPlanActivity(data.token, "pdf_download", {
          value: Math.round((Date.now() - startedAt.current) / 1000),
          detail: currentUnits(),
        });
      } catch (err) {
        console.error("[BuildPlan] PDF generation failed:", err);
        setState({ phase: "error" });
        trackPlanActivity(data.token, "pdf_error", { detail: err instanceof Error ? err.message : String(err) });
      }
    },
    [data],
  );

  const handleSnapshots = useCallback(
    (snapshots: Record<string, string>) => {
      snapshotsRef.current = snapshots;
      writePdf(snapshots);
    },
    [writePdf],
  );

  const handleProgress = useCallback((done: number) => setState({ phase: "rendering", done }), []);

  const start = () => {
    startedAt.current = Date.now();
    trackPlanActivity(data.token, "pdf_start");
    if (snapshotsRef.current) {
      writePdf(snapshotsRef.current);
      return;
    }
    setState({ phase: "rendering", done: 0 });
  };

  const busy = state.phase === "rendering" || state.phase === "writing";
  const pct = state.phase === "rendering" ? Math.round((state.done / totalRenders) * 100) : 0;

  return (
    <div className="px-5 py-4">
      {state.phase === "rendering" && (
        <PlanSnapshots types={data.plan.moduleTypes} onProgress={handleProgress} onComplete={handleSnapshots} />
      )}
      <div className="flex items-center gap-3">
        <FileText className="h-5 w-5 shrink-0 text-stone-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">Printable PDF</p>
          <p className="truncate text-xs text-stone-500">
            {state.phase === "rendering"
              ? `Drawing step ${Math.min(state.done + 1, totalRenders)} of ${totalRenders}. Keep this tab open.`
              : state.phase === "writing"
                ? "Putting it together…"
                : state.phase === "error"
                  ? "That didn't work. Try again."
                  : `${totalRenders} steps, cut list, checklists`}
          </p>
        </div>
        <button
          onClick={start}
          disabled={busy}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 text-xs font-bold text-stone-200 transition hover:border-yellow-400/60 hover:text-yellow-300 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busy ? `${pct}%` : state.phase === "done" ? "Again" : "Download"}
        </button>
      </div>
      {state.phase === "rendering" && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-yellow-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

// ── Start building: the guide first, the PDF beneath ─────────────────────

function BuildStart({ data, onLaunch }: { data: Ready; onLaunch: () => void }) {
  const steps = data.plan.moduleTypes.reduce((s, t) => s + t.steps.length, 0);
  if (data.tier !== "interactive") return <GuideLocked data={data} />;
  return (
    <section className="overflow-hidden rounded-2xl border border-yellow-400/30 bg-slate-900">
      <button
        type="button"
        onClick={onLaunch}
        className="group relative flex w-full items-center gap-4 overflow-hidden p-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-yellow-400"
      >
        <span className="pointer-events-none absolute -left-10 -top-16 h-44 w-44 rounded-full bg-yellow-400/15 blur-3xl" />
        <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-yellow-500 shadow-lg shadow-yellow-500/25 transition group-hover:scale-105">
          <Play className="ml-0.5 h-6 w-6 fill-gray-950 text-gray-950" aria-hidden />
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-lg font-black leading-tight text-white">Start building</span>
          <span className="mt-0.5 block text-sm text-stone-400">
            {data.plan.moduleCount > 1
              ? `3D guide, ${steps} steps. A live map shows which module goes where.`
              : `3D guide, ${steps} steps. Tap any part for its exact size.`}
          </span>
        </span>
        <ChevronRight className="relative h-6 w-6 shrink-0 text-yellow-400 transition group-hover:translate-x-0.5" aria-hidden />
      </button>
      <div className="border-t border-slate-800">
        <PdfCard data={data} />
      </div>
    </section>
  );
}

/** Pro and lead installers: the PDF plan, with the 3D guide sold like any plan. */
function GuideLocked({ data }: { data: Ready }) {
  const mini = isMiniDesign(data.design);
  const buyHref = mini
    ? "/plans/mini"
    : `/plans/tote-racks?design=${encodeTotePlanDesign(data.design)}${data.design.name ? `&name=${encodeURIComponent(data.design.name)}` : ""}`;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
      <div className="flex items-center gap-4 p-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-800">
          <Lock className="h-6 w-6 text-stone-400" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-black leading-tight text-white">3D build guide</span>
          <span className="mt-0.5 block text-sm text-stone-400">Comes with a purchased build plan. Your PDF plan is below.</span>
        </span>
        <Link
          href={buyHref}
          className="shrink-0 rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-gray-950 transition hover:bg-yellow-300"
        >
          Buy the plan
        </Link>
      </div>
      <div className="border-t border-slate-800">
        <PdfCard data={data} />
      </div>
    </section>
  );
}

// ── Build another (All-Access) ───────────────────────────────────────────

/** Bundle: the Mini Tote Rack Plans came with this order. Its own link (also emailed). */
function BundleMiniCard({ token }: { token: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-yellow-400/40 bg-yellow-400/5 p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-base font-black text-white">Your Mini Tote Rack Plans are ready too</p>
        <p className="mt-0.5 text-sm text-stone-400">
          Every mini rack you design, for life, for 6.5 qt totes. We emailed the link as well.
        </p>
      </div>
      <Link
        href={`/plans/build?token=${token}`}
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-yellow-300"
      >
        Open the mini plans
      </Link>
    </div>
  );
}

function BuildAnotherCard({ token, mini = false }: { token: string; mini?: boolean }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-5 sm:flex-row sm:items-center">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10">
        <InfinityIcon className="h-6 w-6 text-emerald-400" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-base font-black text-white">Build another? It&apos;s included.</p>
        <p className="mt-0.5 text-sm text-stone-400">
          {mini
            ? "Your Mini Tote Rack Plans cover every mini rack you design, for life."
            : "All-Access covers every tote organizer you design, for life."}{" "}
          Pick a new size and get its plan, 3D guide and PDF, free.
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
        <Link
          href={`/plans?member=${token}`}
          onClick={() => trackPlanActivity(token, "build_another")}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" /> Build another plan
        </Link>
        <Link href={libraryHref(token)} className="text-center text-xs font-semibold text-emerald-300 hover:underline">
          All my plans
        </Link>
      </div>
    </div>
  );
}

// ── Checklists ───────────────────────────────────────────────────────────
//
// Shopping list and tools are tick-off lists: tap a row to cross it out.
// Ticks are kept on this device (per plan), so a builder can shop on their
// phone and come back to the same list in the garage.

function useChecked(key: string) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setChecked(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* storage unavailable: lists still work, just aren't remembered */
    }
  }, [key]);
  const update = (next: Set<string>) => {
    setChecked(next);
    try {
      if (next.size) localStorage.setItem(key, JSON.stringify([...next]));
      else localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  };
  const toggle = (id: string) => {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  };
  return { checked, toggle, reset: () => update(new Set()) };
}

function CheckBox({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
        on ? "border-yellow-400 bg-yellow-400 text-gray-950" : "border-slate-600 bg-slate-950"
      }`}
    >
      {on && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
    </span>
  );
}

function ListHeader({
  icon,
  title,
  done,
  total,
  onReset,
}: {
  icon: React.ReactNode;
  title: string;
  done: number;
  total: number;
  onReset: () => void;
}) {
  const complete = total > 0 && done === total;
  return (
    <div className="mb-4">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="flex-1 text-sm font-bold text-white">{title}</h3>
        {done > 0 && (
          <button type="button" onClick={onReset} className="text-[11px] font-semibold text-stone-500 hover:text-stone-300">
            Reset
          </button>
        )}
        <span className={`text-xs font-bold tabular-nums ${complete ? "text-emerald-400" : "text-stone-400"}`}>
          {complete ? "All set" : `${done} of ${total}`}
        </span>
      </div>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${complete ? "bg-emerald-400" : "bg-yellow-400"}`}
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

function Checklists({ data }: { data: Ready }) {
  const items = data.plan.shoppingList;
  const tools = data.plan.allTools;
  const planKey = data.token ?? items.map((i) => `${i.qty}${i.name}`).join("|");
  const shop = useChecked(`sn_plan_shop:${planKey}`);
  const kit = useChecked(`sn_plan_tools:${planKey}`);
  const itemId = (item: (typeof items)[number]) => `${item.name}|${item.detail}`;
  const m = useMeasure();
  const shopDone = items.filter((i) => shop.checked.has(itemId(i))).length;
  const toolsDone = tools.filter((t) => kit.checked.has(t)).length;

  // Progress, once they've settled for a moment (not every tap).
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => trackPlanActivity(data.token, "shop_progress", { value: shopDone, total: items.length }), 2500);
    return () => clearTimeout(t);
  }, [shopDone, items.length, data.token]);
  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => trackPlanActivity(data.token, "tools_progress", { value: toolsDone, total: tools.length }), 2500);
    return () => clearTimeout(t);
  }, [toolsDone, tools.length, data.token]);
  const toggleShop = (id: string) => {
    touched.current = true;
    shop.toggle(id);
  };
  const toggleKit = (id: string) => {
    touched.current = true;
    kit.toggle(id);
  };
  // Where the shopping list's links go: Home Depot for every line, or the
  // online deals we have for the hardware. Remembered on this device.
  const [shopAt, setShopAt] = useState<"homedepot" | "online">("homedepot");
  useEffect(() => {
    try {
      if (localStorage.getItem("sn_plan_shop_at") === "online") setShopAt("online");
    } catch {
      /* storage unavailable: default stays */
    }
  }, []);
  const chooseShopAt = (where: "homedepot" | "online") => {
    setShopAt(where);
    trackPlanActivity(data.token, "shop_store", { detail: where });
    try {
      localStorage.setItem("sn_plan_shop_at", where);
    } catch {
      /* ignore */
    }
  };
  const hasOnline = items.some((i) => i.url);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <ListHeader
          icon={<ShoppingCart className="h-4 w-4 text-stone-500" />}
          title="Shopping List"
          done={shopDone}
          total={items.length}
          onReset={shop.reset}
        />
        <div className="-mt-1 mb-3 flex items-center gap-1.5 text-[11px] font-semibold">
          <span className="text-stone-500">Shop at</span>
          <button
            type="button"
            aria-pressed={shopAt === "homedepot"}
            onClick={() => chooseShopAt("homedepot")}
            className={`rounded-full px-2.5 py-1 transition ${
              shopAt === "homedepot" ? "bg-[#f96302] text-white" : "border border-slate-700 text-stone-400 hover:text-stone-200"
            }`}
          >
            Home Depot
          </button>
          {hasOnline && (
            <button
              type="button"
              aria-pressed={shopAt === "online"}
              onClick={() => chooseShopAt("online")}
              className={`rounded-full px-2.5 py-1 transition ${
                shopAt === "online" ? "bg-yellow-400 text-gray-950" : "border border-slate-700 text-stone-400 hover:text-stone-200"
              }`}
            >
              Online deals
            </button>
          )}
        </div>
        <ul className="-mx-2 space-y-0.5">
          {items.map((item) => {
            const on = shop.checked.has(itemId(item));
            const hd = shopAt === "homedepot";
            const href = hd ? homeDepotLink(item.name) : item.url;
            return (
              <li key={itemId(item)} className="flex items-start gap-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggleShop(itemId(item))}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2 py-2 text-left text-xs transition hover:bg-white/[0.03] active:bg-white/[0.06]"
                >
                  <CheckBox on={on} />
                  <span className={`w-12 shrink-0 pt-0.5 font-mono font-bold transition ${on ? "text-stone-600 line-through" : "text-yellow-400"}`}>
                    {item.qty}
                  </span>
                  <span className={`min-w-0 flex-1 pt-0.5 transition ${on ? "line-through decoration-stone-500" : ""}`}>
                    <span className={`font-semibold ${on ? "text-stone-500" : "text-stone-200"}`}>{m(item.name, { keep: true })}</span>
                    <span className={`block ${on ? "text-stone-600" : "text-stone-500"}`}>{m(item.detail)}</span>
                  </span>
                </button>
                {href && (
                  <a
                    href={href}
                    target="_blank"
                    rel={hd ? "noopener noreferrer" : "noopener noreferrer sponsored"}
                    onClick={() =>
                      trackPlanActivity(data.token, hd ? "homedepot_link" : "buy_link", { detail: item.name })
                    }
                    className={`mr-2 mt-2 flex h-fit shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                      on
                        ? "border-slate-700 text-stone-600"
                        : hd
                          ? "border-[#f96302]/50 text-[#ff8a3d] hover:bg-[#f96302]/10"
                          : "border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10"
                    }`}
                  >
                    {hd ? "Home Depot" : "Buy"}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
        {shopAt === "homedepot" ? (
          <p className="mt-3 text-[10px] leading-snug text-stone-600">{HOME_DEPOT_NOTE}</p>
        ) : (
          hasOnline && <p className="mt-3 text-[10px] leading-snug text-stone-600">{AFFILIATE_DISCLOSURE}</p>
        )}
      </div>
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:self-start">
        <ListHeader
          icon={<Wrench className="h-4 w-4 text-stone-500" />}
          title="Tools"
          done={toolsDone}
          total={tools.length}
          onReset={kit.reset}
        />
        <ul className="-mx-2 space-y-0.5">
          {tools.map((tool) => {
            const on = kit.checked.has(tool);
            return (
              <li key={tool}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggleKit(tool)}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-xs transition hover:bg-white/[0.03] active:bg-white/[0.06]"
                >
                  <CheckBox on={on} />
                  <span className={`pt-0.5 transition ${on ? "text-stone-600 line-through decoration-stone-500" : "text-stone-200"}`}>
                    {m(tool)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────

function BuildPlanInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [result, setResult] = useState<OpenTotePlanResult | null>(null);
  // Bought the mini with it (bundle): its link, kept after the URL swaps to ?token=
  const [bundleMiniToken, setBundleMiniToken] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  // Admin "customer view": show the page the way a paying owner sees it (see lib/customer-view)
  const [customerView, setCustomerView] = useCustomerView();
  // Review prompt: from the review email (?review=1&stars=N), or after the
  // buyer reaches the last step of the guide's last section and closes it.
  const fromReviewEmail = searchParams.get("review") === "1";
  const emailStars = Number(searchParams.get("stars")) || 0;
  const finishedGuide = useRef(false);
  const [reviewNudge, setReviewNudge] = useState(0);
  const lastSection = useRef<{ index: number; total: number }>({ index: 0, total: 0 });
  /** How the guide was opened, for plan activity: the page button or a ?guide=1 link. */
  const guideVia = useRef<"button" | "link">("button");
  const measure = useMeasure();
  const started = useRef(false);
  /** What to re-open with after the device is verified (keeps an upgrade session). */
  const reopenRef = useRef<OpenTotePlanInput | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = searchParams.get("token");
    const sessionId = searchParams.get("session_id");
    const upgradeSessionId = searchParams.get("upgrade_session_id") ?? undefined;
    // Old PDFs link "upgrade=1": everyone has the guide now, so open it.
    const wantsUpgrade = searchParams.get("upgrade") === "1";
    const wantsGuide = searchParams.get("guide") === "1" || wantsUpgrade;

    let input: OpenTotePlanInput | null = null;
    if (token) input = { token, upgradeSessionId };
    else if (sessionId) input = { sessionId };
    else if (searchParams.get("lead")) input = { leadId: searchParams.get("lead")! };
    else if (searchParams.get("access") === "pro") {
      input = { proDesign: designFromSearchParams(searchParams) };
    }

    if (!input) {
      router.replace("/plans");
      return;
    }

    reopenRef.current = "token" in input ? input : null;
    openTotePlan(input).then((res) => {
      setResult(res);
      if (res.ok && res.bundleMiniToken) setBundleMiniToken(res.bundleMiniToken);
      // New device: the verify screen re-opens with the token itself.
      if (!res.ok && res.verify && sessionId) router.replace(`/plans/build?token=${res.verify.token}`);
      if (!res.ok) return;
      // First open straight from checkout (the access email just went out): a sale.
      if (sessionId && res.emailSentTo && res.access === "purchase") {
        // What Stripe charged (else the offer this browser had), with the
        // webhook's event id so Meta counts the browser + server copies once.
        const promo = readPromo();
        const cents = res.paidCents ?? (promo ? TOTE_PLAN_FRIDAY.price : totePlanOfferPrice(readOffer()?.code));
        metaTrack(
          "Purchase",
          { content_name: isMiniDesign(res.design) ? META_PLAN_NAMES.mini : META_PLAN_NAMES.full, content_type: "product", currency: "USD", value: cents / 100 },
          purchaseEventId(sessionId),
        );
        forgetPromo();
      }
      if (wantsGuide && res.tier === "interactive") {
        guideVia.current = "link";
        setGuideOpen(true);
      }
      // Swap one-time params for the permanent link.
      if (res.token && (sessionId || upgradeSessionId || wantsUpgrade || wantsGuide)) {
        router.replace(`/plans/build?token=${res.token}`);
      }
    });
  }, [searchParams, router]);

  // ── Plan activity (purchases only: Pro / installer access has no token) ──
  const planToken = result?.ok ? result.token : undefined;
  useEffect(() => {
    if (!guideOpen || !planToken) return;
    const openedAt = Date.now();
    trackPlanActivity(planToken, "guide_open", { detail: guideVia.current });
    guideVia.current = "button";
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      trackPlanActivity(planToken, "guide_close", { value: Math.round((Date.now() - openedAt) / 1000) });
    };
    // Leaving the page with the guide open counts as closing it.
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [guideOpen, planToken]);
  // Where the buyer is in the guide, for "Text a builder" (e.g. "Module A · step 5 of 11")
  const [helpContext, setHelpContext] = useState<string | null>(null);
  const handleGuideActivity = useCallback(
    (a: GuideActivity) => {
      setHelpContext(a.kind === "section" ? a.label : `${a.label} · step ${a.step} of ${a.total}`);
      if (a.kind === "section") {
        lastSection.current = { index: a.index, total: a.total };
        trackPlanActivity(planToken, "guide_section", { detail: a.label, value: a.index, total: a.total });
      } else {
        const s = lastSection.current;
        if (a.step === a.total && s.total > 0 && s.index === s.total) finishedGuide.current = true;
        trackPlanActivity(planToken, "guide_step", { detail: a.label, value: a.step, total: a.total });
        if (a.step === a.total) trackPlanActivity(planToken, "guide_section_done", { detail: a.label, total: a.total });
      }
    },
    [planToken],
  );

  if (!result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="text-center">
          <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-yellow-400" />
          <p className="text-sm text-stone-500">Loading your build plan…</p>
        </div>
      </div>
    );
  }

  if (!result.ok && result.verify) {
    const { token } = result.verify;
    return (
      <DeviceVerify
        token={token}
        emailHint={result.verify.emailHint}
        onVerified={() => {
          setResult(null);
          openTotePlan(reopenRef.current ?? { token }).then(setResult);
        }}
      />
    );
  }

  if (!result.ok) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-red-500/20 bg-slate-900 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-400" />
          <h1 className="mb-2 text-base font-bold text-white">We couldn&apos;t open this plan</h1>
          <p className="mb-5 text-sm text-stone-500">{result.error}</p>
          <a
            href="/plans"
            className="block rounded-xl bg-yellow-400 py-3 text-sm font-bold text-gray-950 transition hover:bg-yellow-300"
          >
            Back to Plans
          </a>
        </div>
      </div>
    );
  }

  const { plan } = result;
  const dims = plan.dimensions;

  const asCustomer = customerView && result.access === "admin";
  return (
    <div className="min-h-screen bg-slate-950">
      {guideOpen && result.tier === "interactive" && (
        <div className="fixed inset-0 z-50">
          <ModularBuildGuide
            plan={plan}
            onClose={() => {
              setGuideOpen(false);
              if (finishedGuide.current) {
                finishedGuide.current = false;
                setReviewNudge((n) => n + 1);
              }
            }}
            onActivity={handleGuideActivity}
            links={{ homeHref: result.token ? libraryHref(result.token) : "/plans", jig: result.jig }}
          />
        </div>
      )}

      {result.access === "purchase" && result.token && (
        <PlanHelpChat token={result.token} context={helpContext} autoOpen={searchParams.get("help") === "1"} />
      )}

      <header className="border-b border-slate-800 bg-slate-900 px-4 py-4">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <a href="/plans">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={36} height={36} className="rounded" />
          </a>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-bold text-white">{plan.name}</h1>
            <p className="text-[10px] text-stone-500">{result.access === "purchase" || asCustomer ? TOTE_PLAN_ALL_ACCESS.name : result.tier === "interactive" ? "3D guide + PDF" : "PDF plan"}</p>
          </div>
          {result.access !== "purchase" && !asCustomer && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-400/10 px-3 py-1 text-[10px] font-semibold text-emerald-400">
              <Crown className="h-3 w-3" />
              {result.access === "admin" ? "Admin access" : result.access === "installer" ? "Your customer's plan" : "Included with Pro"}
            </span>
          )}
          {result.access === "admin" && !asCustomer && (
            <button
              type="button"
              onClick={() => setCustomerView(true)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-stone-400 transition hover:text-stone-200"
            >
              View as a customer
            </button>
          )}
          {result.token && (
            <Link
              href={libraryHref(result.token)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300"
            >
              <Home className="h-3.5 w-3.5" />
              My Builds
            </Link>
          )}
        </div>
      </header>

      {result.emailSentTo && (
        <div className="border-b border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5">
          <p className="mx-auto max-w-3xl text-xs text-emerald-300">
            <strong>Check your email</strong> — we sent your permanent link to{" "}
            <span className="font-semibold">{result.emailSentTo}</span>. Bookmark this page to come back any time.
          </p>
        </div>
      )}

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <BuildStart data={result} onLaunch={() => setGuideOpen(true)} />

        {/* Right after purchase: put My Plans on the home screen (or bookmark it) */}
        {result.access === "purchase" && result.token && <SaveToHomeScreen token={result.token} />}

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-stone-400">{measure(plan.summary)}</p>
            <UnitsToggle className="shrink-0" />
          </div>
          {plan.moduleCount > 1 && (
            <div className="mt-4 rounded-xl bg-slate-950/60 p-3">
              <SystemMap design={plan.design} dimensions className="h-36 w-full sm:h-44" />
              <div className="mt-3 flex flex-wrap gap-2">
                {plan.moduleTypes.map((t) => (
                  <span key={t.letter} className="rounded-full bg-slate-800 px-3 py-1 text-[11px] text-stone-300">
                    <strong className="text-yellow-400">{t.label}</strong> · {t.cols}×{t.rows} · build {t.count}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ["Width", dims.totalWidth],
              ["Height", dims.totalHeight],
              ["Depth", dims.depth],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-800/60 px-3 py-2.5 text-center">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">{label}</div>
                <div className="font-mono text-sm font-bold text-white">{measure(value)}</div>
              </div>
            ))}
          </div>
        </div>

        {result.jig && (
          <Link
            href={result.jig.href}
            onClick={() => trackPlanEvent("buyer_next_click", "jig")}
            className="flex items-center gap-4 rounded-2xl border border-dashed border-emerald-500/40 bg-emerald-500/5 p-4 transition hover:border-emerald-400"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10">
              <Wrench className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white">
                {result.jig.owned ? "Your ladder jig plans" : "Build a ladder jig first?"}
              </p>
              <p className="text-xs text-stone-400">
                {result.jig.owned
                  ? "Open the jig guide — rail lines marked for this plan."
                  : `Every ladder frame square and identical, no measuring — ${formatPlanPrice(LADDER_JIG_OWNER_PRICE)} for plan owners.`}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-emerald-400" />
          </Link>
        )}

        {result.access === "purchase" && result.token && (
          <PlanReviewCard token={result.token} autoOpen={fromReviewEmail} initialRating={emailStars} nudge={reviewNudge} />
        )}

        {bundleMiniToken && <BundleMiniCard token={bundleMiniToken} />}

        {result.access === "purchase" && result.token && <BuildAnotherCard token={result.token} mini={isMiniDesign(result.design)} />}

        {/* Built it? Smart Inventory, the $5 lifetime add-on (owners see their racks) — 27-gal racks */}
        {result.access === "purchase" && result.token && !isMiniDesign(result.design) && (
          <SmartInventoryCta inventoryKey={{ token: result.token }} placement="plan" />
        )}
        {/* Admins and paid Pro installers: included, through their account */}
        {(result.access === "admin" || result.access === "pro") && (
          <SmartInventoryCta
            inventoryKey={{ account: true }}
            placement="plan"
            preview={result.access === "admin"}
            customerView={asCustomer}
          />
        )}

        <Checklists data={result} />

        {result.access === "purchase" && result.token && <BuyerNextSteps mini={bundleMiniToken ? undefined : result.miniOffer} />}

        {(result.access === "purchase" || asCustomer) && <BuildForALiving />}

        {result.token && (
          <p className="text-center text-[11px] text-stone-600">
            Lost this page? The link in your email always works, or use &ldquo;Already purchased?&rdquo; on{" "}
            <a href="/plans" className="text-stone-400 underline hover:text-stone-200">the plans page</a>.
          </p>
        )}

        <div className="border-t border-slate-800 pt-6 text-center">
          <p className="mb-2 text-xs text-stone-500">Questions about your build?</p>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Question about my ${plan.name} plan`)}`}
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

export default function BuildPlanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950">
          <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
        </div>
      }
    >
      <BuildPlanInner />
    </Suspense>
  );
}
