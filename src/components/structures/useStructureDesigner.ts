"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — designer state
//
// The spec is the only state that matters (undo/redo over it); everything
// shown is derived from it each change: the frame, its validation and the
// finished skin. The working design is kept on the device and in the page
// address (designer/storage.ts) and reopens on reload.
//
// Keyboard (when not typing in a field):
//   Ctrl/⌘ Z    undo      Ctrl/⌘ Shift Z, Ctrl/⌘ Y    redo
//   1 – 5       finished / x-ray / framing / inside / plan       F    frame the shed
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StructureView } from "@/components/structures/StructureViewport3D";

/** The 3D views, and the plan from above */
export type DesignerView = StructureView | "plan";
import { commit as commitHistory, redo as redoHistory, startHistory, undo as undoHistory, type History } from "@/lib/structures/designer/history";
import { resolveRunConflicts } from "@/lib/structures/designer/edits";
import { hashFor, loadKind, loadLocal, saveKind, saveLocal, specFromHash } from "@/lib/structures/designer/storage";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { TakeoffResult } from "@/lib/structures/pricing/takeoff";
import { getStructureMaterials } from "@/app/actions/structure-materials";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const EMPTY_MATERIALS: TakeoffResult = { lines: [], assumptions: [], tooLong: [] };
/** Wait this long after the last change before asking for the materials */
const MATERIALS_DELAY_MS = 250;

/** Wait this long after the last change before saving */
const SAVE_DELAY_MS = 300;

export const START_SPEC: StructureSpec = PRESETS["shed-10x12"];

let gestures = 0;
/** A key for one continuous change (a slider drag): it undoes as one step */
export const newGesture = () => `g${++gestures}`;

/**
 * `initial`: a saved project's design, opened instead of the address or the device's copy.
 * `inAddress`: keep the design in the page address. Off for the public designer, where a
 * shareable link is what the $29 unlock buys; there it is kept on the device only.
 */
export function useStructureDesigner(initial?: StructureSpec | null, { inAddress = true }: { inAddress?: boolean } = {}) {
  const [history, setHistory] = useState<History<StructureSpec>>(() => startHistory(resolveRunConflicts(initial ?? START_SPEC).spec));
  const [view, setView] = useState<DesignerView>("finished");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [frameRequest, setFrameRequest] = useState(0);
  /** The "what are you building" chooser, open on a kind, or closed */
  const [starter, setStarter] = useState<StructureSpec["kind"] | null>(null);
  const loaded = useRef(false);
  const spec = history.present;

  // Open the design in the address, else the one kept on this device; with
  // neither, a first visit: ask what they're building
  // Links from the coop and shed pages: ?start=<preset> opens that size,
  // ?kind=coop|shed the last design of that kind here, or the chooser on it.
  // Both are read once and dropped from the address.
  useEffect(() => {
    // Once: it drops ?start / ?kind from the address, so a second run (React
    // runs effects twice in development) would no longer see them
    if (loaded.current) return;
    if (!initial) {
      const q = new URLSearchParams(window.location.search);
      const start = q.get("start");
      const kind = q.get("kind");
      if (q.has("start") || q.has("kind")) {
        q.delete("start");
        q.delete("kind");
        const rest = q.toString();
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
      }
      const saved = specFromHash(window.location.hash) ?? loadLocal();
      const preset = start && Object.hasOwn(PRESETS, start) ? PRESETS[start as keyof typeof PRESETS] : null;
      if (preset) {
        if (saved) saveKind(saved);
        setHistory(startHistory(resolveRunConflicts(preset).spec));
      } else if (kind === "coop" || kind === "shed") {
        const mine = saved?.kind === kind ? saved : loadKind(kind);
        if (saved && saved !== mine) saveKind(saved);
        // With none of that kind, the chooser opens over the design they had
        const shown = mine ?? saved;
        if (shown) setHistory(startHistory(resolveRunConflicts(shown).spec));
        if (!mine) setStarter(kind);
      } else if (saved) setHistory(startHistory(resolveRunConflicts(saved).spec));
      else setStarter("shed");
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load
  }, []);

  // Keep it: on the device and in the address (replace, so Back leaves the page)
  useEffect(() => {
    if (!loaded.current) return;
    const id = window.setTimeout(() => {
      saveLocal(spec);
      // Public: drop a design link it was opened from, so the address never carries one
      const url = `${window.location.pathname}${window.location.search}${inAddress ? hashFor(spec) : ""}`;
      window.history.replaceState(window.history.state, "", url);
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [spec, inAddress]);

  // Every change is put right where the run would clash with a door, lid,
  // window or the pop door (resolveRunConflicts); what moved is said once
  const fixed = useRef<string[]>([]);
  const [fixes, setFixes] = useState<string[]>([]);
  const settle = useCallback((next: StructureSpec) => {
    const r = resolveRunConflicts(next);
    if (r.fixes.length) fixed.current = r.fixes;
    return r.spec;
  }, []);
  useEffect(() => {
    if (!fixed.current.length) return;
    setFixes(fixed.current);
    fixed.current = [];
  }, [history]);
  const clearFixes = useCallback(() => setFixes([]), []);
  const apply = useCallback(
    (next: StructureSpec, gesture?: string) => {
      setHistory((h) => commitHistory(h, settle(next), gesture));
    },
    [settle],
  );
  /** Apply a change made from the current spec (safe against stale closures) */
  const change = useCallback(
    (fn: (current: StructureSpec) => StructureSpec, gesture?: string) => {
      setHistory((h) => commitHistory(h, settle(fn(h.present)), gesture));
    },
    [settle],
  );
  /**
   * Start a new design (from the chooser). The one it replaces is kept for
   * its kind, so the toggle can return to it; it also stays one undo away.
   */
  const begin = useCallback((next: StructureSpec) => {
    setHistory((h) => {
      saveKind(h.present);
      return commitHistory(h, settle(next));
    });
    setStarter(null);
  }, [settle]);
  /**
   * The shed / coop toggle: back to the last design of that kind on this
   * device, or, with none, the chooser open on it.
   */
  const switchKind = useCallback(
    (kind: StructureSpec["kind"]) => {
      if (kind === spec.kind) return;
      const kept = loadKind(kind);
      if (kept) begin(kept);
      else setStarter(kind);
    },
    [spec.kind, begin],
  );
  const undo = useCallback(() => setHistory(undoHistory), []);
  const redo = useCallback(() => setHistory(redoHistory), []);
  const frame = useCallback(() => setFrameRequest((n) => n + 1), []);

  // ── Derived ───────────────────────────────────────────────────────────
  const derived = useMemo(() => {
    const t0 = performance.now();
    const framing = frameStructure(spec);
    const ms = performance.now() - t0;
    const validation = validateStructure(spec, framing);
    const slabs = buildSurfaces(spec, framing);
    return { framing, validation, slabs, ms };
  }, [spec]);

  // The materials list comes from the server (app/actions/structure-materials):
  // its counting rules don't ship to the browser. The last list stays on
  // screen while the next one is worked out.
  const [materials, setMaterials] = useState<TakeoffResult>(EMPTY_MATERIALS);
  const [materialsFor, setMaterialsFor] = useState<StructureSpec | null>(null);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const res = await getStructureMaterials(spec);
        if (!live) return;
        if (res.ok) {
          setMaterials(res.materials);
          setMaterialsFor(spec);
          setMaterialsError(null);
        } else setMaterialsError(res.error);
      } catch {
        if (live) setMaterialsError("Couldn't work out the materials. Check your connection.");
      }
    }, MATERIALS_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [spec]);
  /** First list still on its way: totals aren't known yet */
  const materialsReady = materialsFor !== null;
  /** The list on screen is for an earlier version of the design */
  const materialsStale = materialsFor !== spec;

  // A selected member that no longer exists is no longer selected
  const selected = useMemo(() => derived.framing.members.find((m) => m.id === selectedId) ?? null, [derived, selectedId]);

  // ── Keyboard ──────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        redo();
      } else if (!mod && !e.altKey) {
        if (key === "1") setView("finished");
        else if (key === "2") setView("xray");
        else if (key === "3") setView("framing");
        else if (key === "4") setView("inside");
        else if (key === "5") setView("plan");
        else if (key === "f") frame();
        else if (key === "escape") setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, frame]);

  return {
    spec,
    apply,
    change,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    /** What the last change moved to keep the run clear of the coop's doors */
    fixes,
    clearFixes,
    view,
    setView,
    selected,
    select: setSelectedId,
    frameRequest,
    frame,
    starter,
    openStarter: setStarter,
    begin,
    switchKind,
    ...derived,
    materials,
    materialsReady,
    materialsStale,
    materialsError,
  };
}

export type Designer = ReturnType<typeof useStructureDesigner>;
