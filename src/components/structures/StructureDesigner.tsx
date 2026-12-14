"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the designer
//
//   ┌──────────────────────────────────────────┬──────────────┐
//   │ size label            Finished X-ray Framing │  controls   │
//   │                 3D view                  │  (scrolls)   │
//   │ selected member   undo redo recenter     │              │
//   ├──────────────────────────────────────────┤              │
//   │ issues: errors block the plan, warnings don't            │
//   └──────────────────────────────────────────┴──────────────┘
// On a phone the controls live behind a tab bar fixed to the bottom of
// the screen (Size, Flock, Roof, Openings, Walls, Site). A tab opens its
// sections in a sheet over the lower half; the view shrinks and scrolls to
// the top so the model stays in sight while it changes. Tap the open tab,
// the close button or Escape to put the sheet away.
//
// A bar stuck to the top of the screen keeps the size and the running
// materials total in sight while scrolling or changing the design. Below
// the view: the materials list, priced at Home Depot (near the buyer once
// they give a ZIP). The cut list, drawings and the build guide are
// later phases; the frame shown here is the real one the plans are built from.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, Bird, Camera, Check, Hammer, BrickWall, DoorOpen, Expand, Fence, FileDown, FilePlus2, FolderOpen, House, Warehouse, Loader2, MapPin, Maximize, Redo2, Ruler, Share2, Shrink, Undo2, X, type LucideIcon } from "lucide-react";
import StructureSummary from "@/components/structures/StructureSummary";
import { preloadSnapshotLogo, takeSnapshot } from "@/components/structures/snapshot";
import StructureProjectPanel, { useProject } from "@/components/structures/StructureProjectPanel";
import type { Project } from "@/app/actions/structure-projects";
import StructureItemCard from "@/components/structures/StructureItemCard";
import type { PickedItem } from "@/lib/structures/render/plan";
import StructureInspector, { inspectorTabs, type InspectorTab } from "@/components/structures/StructureInspector";
import StructureMaterials, { formatMoney, usePricedMaterials } from "@/components/structures/StructureMaterials";
import type { InstallerPrices } from "@/lib/structures/pricing/pricing";
import StructurePlan2D, { PlanEditor, type PlanSelection } from "@/components/structures/StructurePlan2D";
import StructureStart from "@/components/structures/StructureStart";
import StructureChecks, { useChecks } from "@/components/structures/StructureChecks";
import type { CheckTab } from "@/lib/structures/checks";
import { newGesture, useStructureDesigner, type DesignerView } from "@/components/structures/useStructureDesigner";
import { updateOpening } from "@/lib/structures/designer/edits";
import DesignUnlockDialog, { type UnlockReason } from "@/components/structures/DesignUnlockDialog";
import BuilderPitch from "@/components/structures/BuilderPitch";
import { GetItBuiltDialog } from "@/components/structures/BuilderFinder";
import { DESIGN_UNLOCK_LIST_PRICE, DESIGN_UNLOCK_PRICE, DESIGN_UNLOCK_SALE_ON } from "@/lib/structures/design-unlock";
import { DesignPrice } from "@/components/structures/DesignPrice";
import { hashFor } from "@/lib/structures/designer/storage";
import { formatFeetInches, formatInches } from "@/lib/builder/units";
import { getStructureStock } from "@/lib/structures/catalog";

const StructureViewport3D = dynamic(() => import("@/components/structures/StructureViewport3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-slate-500" />
    </div>
  ),
});

const VIEWS: { id: DesignerView; label: string }[] = [
  { id: "finished", label: "Finished" },
  { id: "xray", label: "X-ray" },
  { id: "framing", label: "Framing" },
  { id: "inside", label: "Inside" },
  { id: "plan", label: "Plan" },
];

const TAB_ICONS: Record<InspectorTab, LucideIcon> = { size: Ruler, flock: Bird, run: Fence, roof: House, openings: DoorOpen, walls: BrickWall, site: MapPin };

const ft = (inches: number) => {
  const f = inches / 12;
  return Number.isInteger(f) ? `${f}′` : formatFeetInches(inches);
};

export interface DesignerAccountProps {
  /** The installer's id (for their deposit setting) and name */
  id: string;
  name: string;
  /** Their own material prices, over the store prices */
  prices?: InstallerPrices;
}

/**
 * `account`: an installer with designer access; they get projects.
 * `project`: the saved project the page opened (?project=<id>).
 */
export default function StructureDesigner({ account = null, project: initialProject = null }: { account?: DesignerAccountProps | null; project?: Project | null } = {}) {
  // Public: no design link in the address; sharing is what the unlock buys
  const d = useStructureDesigner(initialProject?.spec, { inAddress: !!account });
  const [unlock, setUnlock] = useState<UnlockReason | null>(null);
  // "Get it built": find a builder by ZIP or send it to someone you know (#build opens it)
  const [building, setBuilding] = useState(false);
  useEffect(() => {
    if (!account && window.location.hash === "#build") setBuilding(true);
  }, [account]);
  const pricing = usePricedMaterials(d, account?.prices);
  const projectState = useProject(d, initialProject);
  const [panel, setPanel] = useState(false);
  // "New project" from the list: start from the chooser, not the last design
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
    d.openStarter(d.spec.kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load
  }, []);
  const { spec, framing, validation, view, selected } = d;
  // The plan: what's selected on it, and what it shows
  const [planSel, setPlanSel] = useState<PlanSelection>(null);
  // What was tapped in the finished 3D view: a wall, a door, window or vent in it, the run, the roof, the nests or a ramp
  const [picked, setPicked] = useState<PickedItem | null>(null);
  const closePicked = useCallback(() => setPicked(null), []);
  // A drag of the picked door, window or vent in 3D: one undo step for the whole drag
  const dragGesture = useRef<string | null>(null);
  const { change } = d;
  const dragOpening = useCallback(
    (id: string, offset: number | null) => {
      if (offset === null) {
        dragGesture.current = null;
        return;
      }
      dragGesture.current ??= newGesture();
      change((s) => updateOpening(s, id, { offset }), dragGesture.current);
    },
    [change],
  );
  // A tap opens its card in place of a phone's tab sheet: one sheet at a time
  const pick = useCallback((item: PickedItem | null) => {
    setPicked(item);
    if (item) setSheet(null);
  }, []);
  // The camera button: the view as a picture, with the logo stamped on
  const snapshot = useRef<(() => HTMLCanvasElement) | null>(null);
  const [snap, setSnap] = useState<"idle" | "busy" | "saved">("idle");
  useEffect(() => preloadSnapshotLogo(), []);
  const takePicture = async () => {
    const draw = snapshot.current;
    if (!draw || snap === "busy") return;
    setSnap("busy");
    const name = `${ft(spec.width)} x ${ft(spec.depth)} ${spec.kind === "coop" ? "coop" : "shed"}`;
    const result = await takeSnapshot(draw, `${ft(spec.width)} × ${ft(spec.depth)} ${spec.kind === "coop" ? "coop" : "shed"}, designed on Storage Network`, `${name.replace(/[^\w -]+/g, "").trim()}.png`);
    setSnap(result === "failed" ? "idle" : "saved");
    if (result !== "failed") window.setTimeout(() => setSnap("idle"), 2000);
  };
  const [planDims, setPlanDims] = useState(true);
  const [planStuds, setPlanStuds] = useState(false);
  const plan = view === "plan";
  // Its card only while the finished view shows it
  const itemCard = !plan && view === "finished" ? picked : null;
  // Escape puts the card away
  useEffect(() => {
    if (!itemCard) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePicked();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [itemCard, closePicked]);

  // Full screen: the browser's own where it has one for an element, else
  // the view stretched over the page (iPhone Safari has no element full screen)
  const [full, setFull] = useState(false);
  // Phones show the plan's card below the view, wider screens over it: one copy at a time, so each control is on the page once
  const [narrow, setNarrow] = useState(false);
  // Wide screens have the side panel: a tapped item's card goes at its top
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      setNarrow(mq.matches);
      setWide(lg.matches);
    };
    onChange();
    mq.addEventListener("change", onChange);
    lg.addEventListener("change", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      lg.removeEventListener("change", onChange);
    };
  }, []);
  const cardBelow = narrow && !full;
  // Where the tapped item's card shows: over the view in full screen, else the side panel or the phone's sheet
  const itemPlace = !itemCard ? null : full ? "overlay" : wide ? "panel" : "sheet";
  const toggleFull = useCallback(() => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    setFull(true);
    if (document.fullscreenEnabled && viewBox.current?.requestFullscreen) void viewBox.current.requestFullscreen().catch(() => {});
  }, [full]);
  useEffect(() => {
    if (!full) return;
    // Leaving the browser's full screen (Esc there) leaves ours too
    const onChange = () => !document.fullscreenElement && setFull(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && setFull(false);
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [full]);

  // Share: the design is in the link. A phone's share sheet where there is one, else copied
  const [shareNote, setShareNote] = useState<{ text: string; url?: string } | null>(null);
  // A fix note goes after a while, like the share note
  const { fixes, clearFixes } = d;
  useEffect(() => {
    if (!fixes.length) return;
    const id = window.setTimeout(clearFixes, 7000);
    return () => window.clearTimeout(id);
  }, [fixes, clearFixes]);
  useEffect(() => {
    if (!shareNote) return;
    const id = window.setTimeout(() => setShareNote(null), shareNote.url ? 12000 : 2500);
    return () => window.clearTimeout(id);
  }, [shareNote]);
  const share = useCallback(async () => {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hashFor(spec)}`;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) {
      try {
        await navigator.share({ title: spec.name, text: `${spec.name}: a ${spec.kind === "coop" ? "coop" : "shed"} design`, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNote({ text: "Link copied. Anyone with it opens this design." });
    } catch {
      setShareNote({ text: "Copy this link to share the design:", url });
    }
  }, [spec]);

  // Phone: which tab's sheet is open, if any
  const [sheet, setSheet] = useState<InspectorTab | null>(null);
  const tabs = inspectorTabs(spec);
  const viewBox = useRef<HTMLDivElement>(null);
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  // A shed has no Flock tab: close it if the buyer switches away from a coop
  const openTab = sheet && tabs.some((t) => t.id === sheet) ? sheet : null;
  const toggleTab = (id: InspectorTab) => {
    setPicked(null);
    setSheet((cur) => (cur === id ? null : id));
  };
  const checks = useChecks(d);
  // A check's "Change": the tab's controls (the phone sheet, or the side panel's section)
  const changeFromCheck = (tab: CheckTab) => {
    if (window.matchMedia("(min-width: 1024px)").matches) document.getElementById(`inspect-${tab}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else {
      setPicked(null);
      setSheet(tab);
    }
  };
  const toChecks = () => {
    setSheet(null);
    window.setTimeout(() => document.getElementById("checks")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  // The sheet is for phones: close it when the screen grows to the side-panel layout
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const onChange = () => wide.matches && setSheet(null);
    onChange();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    if (!openTab) return;
    viewBox.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    sheetTitle.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTab]);

  // The item's sheet on a phone: the view up under the header, above the sheet, as for a tab
  const itemSheet = itemPlace === "sheet";
  useEffect(() => {
    if (itemSheet) viewBox.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [itemSheet]);

  const fitKey = [spec.width, spec.depth, spec.wallHeight, spec.roof.style, spec.roof.pitch, spec.roof.eaveOverhang].join("|");
  const pitches =
    spec.roof.style === "saltbox" && spec.roof.saltbox ? `${spec.roof.pitch}/12 and ${spec.roof.saltbox.steepPitch}/12` : spec.roof.style === "gambrel" && spec.roof.gambrel ? `${spec.roof.gambrel.lowerPitch}/12 and ${spec.roof.gambrel.upperPitch}/12` : `${spec.roof.pitch}/12`;
  const label = `${ft(spec.width)} × ${ft(spec.depth)} ${spec.roof.style} · ${pitches} · ${formatInches(spec.wallHeight)} walls`;

  return (
    <div className="min-h-screen bg-slate-950 pb-20 text-white lg:pb-0">
      {/* One slim bar, like the dashboard's pages: where you are, and the way back */}
      <header className="border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-[5vw]">
        <div className="mx-auto flex min-h-10 max-w-[1400px] items-center gap-3">
          <a
            href={account ? "/dashboard" : "/plans/sheds-and-coops"}
            aria-label={account ? "Back to your dashboard" : "Back to sheds and coops"}
            className="-ml-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </a>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold text-white">Shed and coop designer</h1>
            <p className="truncate text-xs text-slate-400">
              {account ? account.name : <>Free to design. <DesignPrice /> for the build guide and plans.</>}
            </p>
          </div>
          {!account && (
            <button
              type="button"
              onClick={() => setBuilding(true)}
              aria-haspopup="dialog"
              className="flex min-h-10 flex-none items-center gap-1.5 rounded-xl border border-yellow-400/50 px-3 text-sm font-bold text-yellow-300 hover:bg-yellow-400/10"
            >
              <Hammer className="h-4 w-4" aria-hidden /> Get it built
            </button>
          )}
        </div>
      </header>

      {/* Always in sight: what this is and what its materials cost so far */}
      <div className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/95 px-4 backdrop-blur sm:px-[5vw]">
        <div className="mx-auto flex min-h-14 max-w-[1400px] items-center justify-between gap-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {/* Shed or coop: back to the last of that kind, or the chooser */}
            <div role="radiogroup" aria-label="Structure" className="flex flex-none rounded-xl bg-slate-800 p-1">
              {(
                [
                  ["shed", "Shed", Warehouse],
                  ["coop", "Coop", Bird],
                ] as const
              ).map(([kind, text, Icon]) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={spec.kind === kind}
                  onClick={() => d.switchKind(kind)}
                  className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-300 aria-checked:bg-slate-700 aria-checked:text-white aria-checked:shadow sm:px-3"
                >
                  <Icon className="hidden h-4 w-4 sm:block" /> {text}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => d.openStarter(spec.kind)}
              aria-label="Start a new design"
              className="hidden h-11 min-w-11 flex-none sm:flex items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              <FilePlus2 className="h-5 w-5" /> <span className="hidden xl:inline">New</span>
            </button>
            <p className="hidden min-w-0 truncate text-sm font-semibold text-slate-200 md:block">
              {ft(spec.width)} × {ft(spec.depth)}
              <span className="font-normal text-slate-400"> · {spec.roof.style} roof</span>
            </p>
          </div>
          <div className="flex flex-none items-center gap-1">
          {account && (
            <button
              type="button"
              onClick={() => setPanel(true)}
              aria-haspopup="dialog"
              aria-label={`Project: ${projectState.project?.name ?? "not saved"}${projectState.dirty ? ", unsaved changes" : ""}`}
              className="relative flex h-11 min-w-11 max-w-[14rem] items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              <FolderOpen className="h-5 w-5 flex-none" />
              <span className="hidden truncate sm:inline">{projectState.project?.name ?? "Save project"}</span>
              {projectState.dirty && <span aria-hidden className="absolute right-1 top-1.5 h-2 w-2 rounded-full bg-amber-500 sm:static sm:flex-none" />}
            </button>
          )}
          {!account && (
            <button
              type="button"
              onClick={() => setUnlock("buy")}
              aria-haspopup="dialog"
              className="mr-1 hidden h-11 flex-none items-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-extrabold text-slate-950 shadow-[0_6px_20px_-6px_rgba(250,204,21,0.6)] transition hover:bg-yellow-300 active:scale-[0.98] sm:flex"
            >
              <FileDown className="h-4 w-4" aria-hidden />
              Get the plans
              <span className="rounded-md bg-slate-950/10 px-1.5 py-0.5 tabular-nums"><DesignPrice /></span>
            </button>
          )}
          <button type="button" onClick={() => (account ? void share() : setUnlock("share"))} aria-label="Share this design" className={`${account ? "max-sm:hidden" : ""} flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-200 hover:bg-slate-800`}>
            <Share2 className="h-5 w-5" /> <span className="hidden sm:inline">Share</span>
          </button>
          <a
            href="#materials"
            className="flex min-h-12 flex-none items-center gap-2 rounded-xl px-2 text-right hover:bg-slate-800"
            aria-label={`Materials ${formatMoney(pricing.priced.total)} before tax${pricing.priced.unpriced.length ? ", not counting items without a store price" : ""}. See the list.`}
          >
            <span className="leading-tight">
              <b className={`block text-lg font-extrabold tabular-nums ${d.materialsStale ? "opacity-60" : ""}`}>
                {d.materialsReady ? formatMoney(pricing.priced.total) : "…"}
              </b>
              <span className="block text-[11px] text-slate-400 max-sm:hidden">materials, before tax{pricing.priced.unpriced.length ? " · some items unpriced" : ""}</span>
              {/* Phones: short, so the size still shows beside it */}
              <span className="block text-[11px] text-slate-400 sm:hidden">before tax{pricing.priced.unpriced.length ? " · not all priced" : ""}</span>
            </span>
            <span className="text-sm font-semibold text-yellow-300 underline underline-offset-2">List</span>
          </a>
          </div>
        </div>
      </div>

      {account && panel && (
        <StructureProjectPanel d={d} state={projectState} installerId={account.id} materialsTotal={pricing.priced.total} onClose={() => setPanel(false)} picture={() => snapshot.current?.() ?? null} />
      )}

      {unlock && <DesignUnlockDialog spec={spec} reason={unlock} onClose={() => setUnlock(null)} />}
      {building && <GetItBuiltDialog spec={spec} kind={spec.kind === "coop" ? "coop" : "shed"} onClose={() => setBuilding(false)} />}

      {/* What sharing did, and what a change moved to keep the run clear */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {d.fixes.length > 0 && (
          <div className="pointer-events-auto flex max-w-md items-start gap-3 rounded-xl bg-slate-800 px-4 py-3 text-sm text-white shadow-xl ring-1 ring-white/10">
            <span>{d.fixes.join(" ")}</span>
            <button type="button" onClick={d.clearFixes} aria-label="Dismiss" className="-my-1 -mr-2 flex h-8 w-8 flex-none items-center justify-center rounded-lg hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {shareNote && (
          <div className="pointer-events-auto max-w-md rounded-xl bg-slate-800 px-4 py-3 text-sm text-white shadow-xl ring-1 ring-white/10">
            {shareNote.text}
            {shareNote.url && <input readOnly value={shareNote.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link to this design" className="mt-2 block w-full rounded-lg bg-slate-900 px-2 py-1.5 text-[13px] text-white" />}
          </div>
        )}
      </div>

      <main className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4 sm:px-[5vw] lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div
            ref={viewBox}
            className={`${full ? "fixed inset-0 z-50 h-[100dvh] w-screen" : `relative scroll-mt-[4.5rem] rounded-2xl ${openTab || itemPlace === "sheet" ? "h-[calc(48dvh-5rem-env(safe-area-inset-bottom))] lg:h-[clamp(380px,62vh,680px)]" : "h-[clamp(380px,62vh,680px)]"}`} overflow-hidden bg-gradient-to-b from-[#1f2d40] to-[#0f172a] ring-1 ring-white/5`}
          >
            <StructureViewport3D
              spec={spec}
              members={framing.members}
              slabs={d.slabs}
              run={framing.run}
              view={plan ? "finished" : view}
              floorTop={framing.floor.floorTop}
              selectedId={selected?.id ?? null}
              onSelect={(id) => {
                d.select(id);
                if (id === null) setPicked(null);
              }}
              onPick={!plan && view === "finished" ? pick : null}
              dragOpening={itemCard?.kind === "opening" ? itemCard.id : null}
              onDragOpening={dragOpening}
              frameRequest={d.frameRequest}
              fitKey={fitKey}
              snapshot={snapshot}
            />
            {!plan && (
              // The watermark: on screen here, and stamped on every saved picture.
              // Wider screens: top right, under the view buttons. Phones: in the toolbar's row (below), so the buttons never cover it
              // eslint-disable-next-line @next/next/no-img-element -- a fixed small logo over the canvas
              <img src="/landing_page_logo.png" alt="" aria-hidden width={512} height={196} className="pointer-events-none absolute right-3 top-[4.25rem] hidden h-8 w-auto select-none opacity-75 sm:block" />
            )}
            {plan && <StructurePlan2D d={d} selection={planSel} onSelect={setPlanSel} showDims={planDims} showStuds={planStuds} />}

            <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
              <div className={`pointer-events-auto rounded-xl bg-slate-950/95 px-3 py-2 text-sm shadow-lg ${openTab || itemPlace === "sheet" ? "max-lg:hidden" : ""} ${plan ? "max-sm:hidden" : ""} ${itemPlace === "overlay" ? "sm:invisible" : ""}`}>
                <b className="block font-extrabold">{label}</b>
                <span className="text-slate-400">
                  {framing.stats.memberCount} framing members · {Math.round(framing.stats.area)} sq ft
                </span>
              </div>
              <div role="group" aria-label="View" className="pointer-events-auto inline-flex gap-0.5 rounded-xl border border-slate-800 bg-slate-900 p-0.5 shadow-lg">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={view === v.id}
                    onClick={() => d.setView(v.id)}
                    className="min-h-[40px] whitespace-nowrap rounded-lg px-2 text-sm font-medium aria-pressed:bg-yellow-400 aria-pressed:text-slate-950 sm:px-3"
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2">
              <div className={`pointer-events-auto ${plan ? "max-w-[min(100%,34rem)]" : "max-w-[min(100%,22rem)]"}`}>
                {plan ? (
                  // Phones edit a selection below the view instead, so the card never covers the plan
                  !(planSel && cardBelow) && <PlanEditor d={d} selection={planSel} onSelect={setPlanSel} showDims={planDims} setShowDims={setPlanDims} showStuds={planStuds} setShowStuds={setPlanStuds} />
                ) : itemPlace === "overlay" && itemCard ? (
                  <StructureItemCard d={d} item={itemCard} onClose={closePicked} onPick={pick} place="overlay" className="max-h-[calc(100dvh-6rem)] w-[min(100vw-1.5rem,24rem)]" />
                ) : itemCard ? null : selected ? (
                  <div className="rounded-xl bg-slate-950/95 px-3 py-2 text-sm shadow-lg">
                    <b className="block">{selected.label}</b>
                    <span className="text-slate-300">
                      {getStructureStock(selected.stock)?.label ?? selected.stock}
                      {/* Exact cuts are what the plans sell: an installer's own projects show them, the free designer doesn't */}
                      {account ? ` · cut to ${formatInches(Math.round(selected.length * 16) / 16)}` : ". Exact cuts come with the plans"}
                    </span>
                  </div>
                ) : (
                  <span className="inline-block rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[13px] text-slate-300 shadow">
                    {view === "finished" ? spec.kind === "coop" ? "Tap a wall, door, the roof, nests or run to change it. Drag a picked door to move it" : "Tap a wall, door, window or the roof to change it. Drag a picked door to move it" : view === "inside" ? `Drag to look around. Tap a stud or rafter to see ${account ? "its cut" : "what it is"}` : `Tap a member to see ${account ? "its cut" : "what it is"}`}
                  </span>
                )}
              </div>
              <div className="pointer-events-auto flex gap-1.5">
                {!plan && (
                  // eslint-disable-next-line @next/next/no-img-element -- the phone's watermark, beside the buttons
                  <img src="/landing_page_logo.png" alt="" aria-hidden width={512} height={196} className="pointer-events-none mr-0.5 h-5 w-auto select-none self-center opacity-60 sm:hidden" />
                )}
                <button type="button" onClick={d.undo} disabled={!d.canUndo} aria-label="Undo" className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 shadow disabled:opacity-40">
                  <Undo2 className="h-5 w-5" />
                </button>
                <button type="button" onClick={d.redo} disabled={!d.canRedo} aria-label="Redo" className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 shadow disabled:opacity-40">
                  <Redo2 className="h-5 w-5" />
                </button>
                {!plan && (
                  <button type="button" onClick={() => void takePicture()} disabled={snap === "busy"} aria-label={snap === "saved" ? "Picture saved" : "Save a picture of this view"} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 shadow disabled:opacity-60">
                    {snap === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : snap === "saved" ? <Check className="h-5 w-5 text-emerald-400" /> : <Camera className="h-5 w-5" />}
                  </button>
                )}
                <button type="button" onClick={d.frame} aria-label="Recenter" className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-sm font-medium shadow">
                  <Maximize className="h-4 w-4" /> <span className="hidden sm:inline">Recenter</span>
                </button>
                <button type="button" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} aria-pressed={full} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 shadow">
                  {full ? <Shrink className="h-5 w-5" /> : <Expand className="h-5 w-5" />}
                </button>
              </div>
            </div>
          </div>

          {plan && planSel && cardBelow && (
            <div className="mt-2">
              <PlanEditor d={d} selection={planSel} onSelect={setPlanSel} showDims={planDims} setShowDims={setPlanDims} showStuds={planStuds} setShowStuds={setPlanStuds} />
            </div>
          )}

          <StructureChecks d={d} onChange={changeFromCheck} />
          <StructureMaterials d={d} pricing={pricing} fixCount={checks.counts.fix} />
          <StructureSummary d={d} onChange={changeFromCheck} />
          {!account && <BuilderPitch variant="line" className="px-1 pb-2" />}
        </div>

        <aside aria-label="Design controls" className="hidden rounded-2xl border border-slate-800 bg-slate-900 lg:max-h-[calc(100vh-6rem)] lg:overflow-auto lg:sticky lg:top-[4.5rem] lg:block lg:self-start">
          {/* Not while the phone sheet shows the same controls: one copy of each field and id */}
          {itemPlace === "panel" && itemCard ? (
            <StructureItemCard d={d} item={itemCard} onClose={closePicked} onPick={pick} place="panel" />
          ) : (
            !openTab && <StructureInspector d={d} />
          )}
        </aside>
      </main>

      {/* ── Phone: one tab at a time, in a sheet over the page ───────────── */}
      {openTab && (
        <section
          aria-labelledby="sheet-title"
          className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex max-h-[calc(52dvh-4rem)] flex-col rounded-t-2xl border-t border-slate-800 bg-slate-900 shadow-[0_-12px_32px_rgba(0,0,0,0.14)] lg:hidden"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2">
            <h2 id="sheet-title" ref={sheetTitle} tabIndex={-1} className="text-base font-bold outline-none">
              {tabs.find((t) => t.id === openTab)?.label}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toChecks}
                className={`min-h-9 rounded-full px-2.5 py-1 text-[13px] font-semibold ${checks.counts.fix ? "bg-red-500/10 text-red-300" : checks.counts.read ? "bg-amber-400/10 text-amber-200" : "bg-emerald-500/10 text-emerald-400"}`}
              >
                {checks.counts.fix ? `${checks.counts.fix} to fix` : checks.counts.read ? `${checks.counts.read} to read` : "Checks out"}
              </button>
              <button type="button" onClick={() => setSheet(null)} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <StructureInspector d={d} tab={openTab} />
          </div>
        </section>
      )}
      {itemPlace === "sheet" && itemCard && <StructureItemCard d={d} item={itemCard} onClose={closePicked} onPick={pick} place="sheet" className="lg:hidden" />}
      <nav
        aria-label="Design controls"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-900 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto flex max-w-xl">
          {tabs.map((t) => {
            const Icon = TAB_ICONS[t.id];
            const on = openTab === t.id;
            return (
              <li key={t.id} className="flex-1">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleTab(t.id)}
                  className={`flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[12px] font-semibold ${on ? "text-yellow-300" : "text-slate-300"}`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  {t.label}
                </button>
              </li>
            );
          })}
          {/* The way to buy, always in reach on a phone */}
          {!account && (
            <li className="flex flex-none items-center pl-1 pr-2 sm:hidden">
              <button
                type="button"
                onClick={() => setUnlock("buy")}
                aria-haspopup="dialog"
                aria-label={`Get the plans, ${DESIGN_UNLOCK_PRICE}${DESIGN_UNLOCK_SALE_ON ? `, on sale from ${DESIGN_UNLOCK_LIST_PRICE}` : ""}`}
                className="flex h-12 flex-col items-center justify-center rounded-xl bg-yellow-400 px-3 leading-tight text-slate-950 shadow-[0_6px_20px_-6px_rgba(250,204,21,0.6)] active:scale-[0.97]"
              >
                <span className="text-[13px] font-extrabold">Get plans</span>
                <span className="text-[11px] font-bold tabular-nums opacity-80"><DesignPrice /></span>
              </button>
            </li>
          )}
        </ul>
      </nav>
      <StructureStart d={d} />
    </div>
  );
}
