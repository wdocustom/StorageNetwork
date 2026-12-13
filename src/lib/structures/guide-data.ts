// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the build guide and plans as data (client-safe types)
//
// How a shed or coop goes together step by step, its cut list, the nailing
// schedule, the marked-out angled boards and the construction drawings are
// all worked out on the server (lib/server/structure-guide.ts) and only for
// a design the caller may build: a paid design or an installer's own
// project. The browser gets the result for that one design, as plain data,
// and draws it. The engine that writes it never ships to the browser.
//
// Types only, plus the phase names: nothing here works anything out.
// ═══════════════════════════════════════════════════════════════════════════

import type { BoardCut } from "@/lib/structures/board-cut";
import type { Drawing, WallElevation } from "@/lib/structures/drawings";
import type { StepFastening } from "@/lib/structures/rules/fastening";
import type { TakeoffLine } from "@/lib/structures/pricing/types";
import type { StructureSpec } from "@/lib/structures/spec";

export type BuildPhase = "site" | "floor" | "walls" | "roof" | "skin" | "openings" | "extras";

/** What each phase is called, in the guide and on the customer's progress */
export const PHASE_NAMES: Record<BuildPhase, string> = {
  site: "Site and foundation",
  floor: "Floor",
  walls: "Walls",
  roof: "Roof framing",
  skin: "Roofing and siding",
  openings: "Doors and windows",
  extras: "Finishing",
};

/** One piece a step adds, by cut-list mark */
export interface GuidePart {
  mark: string;
  label: string;
  qty: number;
  length: number;
  stock: string;
  /** How its ends are cut, as a carpenter marks them; null for square ends */
  ends: string | null;
  /** An angled piece's cut as the cut list reads it ("22.5° both ends"); null otherwise */
  angle: string | null;
}

/** One step of the build, worded and resolved */
export interface GuideStep {
  id: string;
  phase: BuildPhase;
  title: string;
  instructions: string[];
  checks: string[];
  /** The framing members this step adds, by id */
  adds: string[];
  parts: GuidePart[];
  fastenings: StepFastening[];
  /** The step's pieces include treated lumber */
  treated: boolean;
  /** Other materials, as a builder reads them: "4 sheets 7/16 OSB" */
  materials: string[];
  /** The plans' sheet code that draws it ("S2"), if one does */
  sheet?: string;
}

/** A cut-list mark: alike pieces together */
export interface GuideCutRow {
  mark: string;
  label: string;
  stock: string;
  length: number;
  qty: number;
  ends: string | null;
  /** Member ids, for the 3D guide to light up */
  ids: string[];
}

/** Notes printed alongside the steps */
export interface GuideNotes {
  /** Treated lumber's fasteners */
  treated: string;
  /** Where the nailing comes from */
  code: string;
}

/** Everything the 3D build guide shows for one design */
export interface StructureGuideData {
  v: 1;
  steps: GuideStep[];
  rows: GuideCutRow[];
  /** Each angled board as it's marked, by cut-list mark */
  cuts: Record<string, BoardCut>;
  notes: GuideNotes;
}

/** A cut-list row as the plans print it */
export interface PlansCutRow {
  mark: string;
  /** The group's heading: "Walls" */
  group: string;
  label: string;
  stock: string;
  length: number;
  qty: number;
  /** "Square", "22.5° both ends", "Rafter pattern" */
  cut: string;
}

/** Everything the building plans PDF draws beyond the design and its materials */
export interface StructurePlansData {
  v: 1;
  /** The design the server worked from: the plans frame this, not an unsaved edit */
  spec: StructureSpec;
  steps: GuideStep[];
  rows: PlansCutRow[];
  floor: Drawing;
  /** One a sheet, in sheet order, with its code */
  walls: (WallElevation & { code: string })[];
  roof: (Drawing & { z: number; code: string }) | null;
  /** The whole frame from the front-left corner, for the step pages */
  whole: Drawing;
  notes: GuideNotes;
  /** The materials list, worked out on the server like the rest (its counting rules stay there) */
  materials: TakeoffLine[];
}
